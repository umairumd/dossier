import { isJoinDay, joinDay, reportingStart } from "@/lib/reports/join-day";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  computeReportStats,
  computeTenureSubmissionRate,
  partitionReporters,
  type ReportStatsInput,
} from "@/lib/helpers/report-stats";
import { dateNDaysAgo, todayInTimezone } from "@/lib/helpers/dates";
import {
  buildCompletionTrend,
  buildSubmittersByDate,
  completionWindows,
} from "@/lib/helpers/completion-trend";
import { deadlineWindow } from "@/lib/helpers/deadline-window";
import { getTeamReportingRoster } from "@/lib/supabase/queries/manager/team";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getTeamActivityLog } from "@/lib/supabase/queries/admin/activity";
import type { AttendanceStatus } from "@/types/attendance";
import type { TeamInsights, TeamMemberStanding } from "@/types/team-insights";

const TREND_DAYS = 60;
const LEADERBOARD_SIZE = 3;
const RECENT_ACTIVITY_SIZE = 40;
// Streak/completion here are bounded to this window deliberately — an
// employee with a streak longer than 90 days would show as capped at 90,
// which is an acceptable trade-off for "one query for the whole team"
// instead of unbounded history per person.
const INSIGHTS_WINDOW_DAYS = 90;

// One query for the whole team's report history (bounded to 90 days),
// reused to compute the 7-day trend AND every member's streak/completion
// — not one query per team member. RLS
// (daily_reports_select_department_as_manager) scopes it to this
// manager's own department, same as every other manager query.
export const getTeamInsights = cache(async (): Promise<TeamInsights> => {
  const supabase = await createClient();
  const settings = await getOrganizationSettings();
  const roster = await getTeamReportingRoster();

  if (roster.length === 0) {
    return {
      trend: [],
      previousAverage: null,
      weeklyCompletionPercentage: 0,
      longestStreaks: [],
      frequentlyMissing: [],
      recentActivity: [],
      memberStandings: [],
    };
  }

  const earliestJoin = roster.reduce((min, member) => {
    const joinDate = joinDay(member, settings.timezone) ?? member.created_at.slice(0, 10);
    return !min || joinDate < min ? joinDate : min;
  }, "");
  // Tenure submission needs reports back to join; streak still uses the
  // attendance window below. Use the earlier of join vs insights window.
  const reportsSince = (() => {
    const windowStart = dateNDaysAgo(INSIGHTS_WINDOW_DAYS - 1);
    return earliestJoin && earliestJoin < windowStart
      ? earliestJoin
      : windowStart;
  })();

  const [
    { data: reports, error },
    { data: attendanceRows },
    recentActivity,
  ] = await Promise.all([
    supabase
      .from("daily_reports")
      .select("id, author_id, report_date, submitted_at")
      .gte("report_date", reportsSince),
    supabase
      .from("attendance_records")
      .select("profile_id, date, status")
      .in(
        "profile_id",
        roster.map((member) => member.id),
      )
      .gte("date", dateNDaysAgo(INSIGHTS_WINDOW_DAYS - 1)),
    getTeamActivityLog(RECENT_ACTIVITY_SIZE),
  ]);

  if (error) {
    throw new Error("Failed to load team report history.");
  }

  const allReports =
    (reports as (ReportStatsInput & { id: string; author_id: string })[]) ?? [];

  // The reports query is scoped by RLS, not by the roster, so it can
  // include authors who aren't in the denominator (e.g. a non-reporting
  // manager or a supervisee). Counting them made the trend exceed 100%
  // (8 submitters / 7 roster = 114%). Numerator and denominator must
  // come from the same set of people.
  const rosterIds = new Set(roster.map((member) => member.id));
  const submittersByDate = buildSubmittersByDate(
    allReports.filter((report) => rosterIds.has(report.author_id)),
  );

  // Grouped by author for the streak/completion computation below — a
  // different shape than submittersByDate (which only needs to know
  // "who submitted," not "with what content"), so kept as its own pass.
  const reportsByAuthor = new Map<string, ReportStatsInput[]>();
  for (const report of allReports) {
    const authorReports = reportsByAuthor.get(report.author_id) ?? [];
    authorReports.push(report);
    reportsByAuthor.set(report.author_id, authorReports);
  }

  const attendanceByAuthor = new Map<string, Map<string, AttendanceStatus>>();
  for (const row of (attendanceRows as {
    profile_id: string;
    date: string;
    status: AttendanceStatus;
  }[]) ?? []) {
    const map = attendanceByAuthor.get(row.profile_id) ?? new Map();
    map.set(row.date, row.status);
    attendanceByAuthor.set(row.profile_id, map);
  }

  const rosterIdList = roster.map((member) => member.id);
  const holidayDates = new Set<string>();
  const holidayCounts = new Map<string, number>();
  for (const id of rosterIdList) {
    const days = attendanceByAuthor.get(id);
    if (!days) continue;
    for (const [date, status] of days) {
      if (status !== "holiday") continue;
      holidayCounts.set(date, (holidayCounts.get(date) ?? 0) + 1);
    }
  }
  // A day only counts the people who had joined by then (see
  // getCompanyCompletion): a new hire isn't "missing" before they started.
  const rosterOn = (date: string) =>
    roster.filter((member) => (joinDay(member, settings.timezone) ?? "") <= date);
  for (const [date, count] of holidayCounts) {
    const expectedThatDay = rosterOn(date).length;
    if (expectedThatDay > 0 && count >= expectedThatDay) holidayDates.add(date);
  }

  const series = buildCompletionTrend(
    TREND_DAYS,
    submittersByDate,
    roster.length,
    settings.workingDays,
    settings.timezone,
    holidayDates,
  ).map((point) => {
    const submitters = submittersByDate.get(point.date) ?? new Set();
    const partition = partitionReporters(
      rosterOn(point.date).map((member) => ({
        id: member.id,
        hasReport: submitters.has(member.id),
        attendanceStatus: attendanceByAuthor.get(member.id)?.get(point.date) ?? null,
        joinedToday: isJoinDay(member, point.date, settings.timezone),
      })),
    );
    const nameById = new Map(roster.map((member) => [member.id, member.full_name]));
    const missingNames = partition.missing
      .map((member) => nameById.get(member.id) ?? "")
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    return {
      ...point,
      submitted: partition.submitted.length,
      expected: partition.expected,
      away: partition.away.length,
      completionPercentage:
        partition.expected === 0
          ? 0
          : Math.min(
              100,
              Math.round((partition.submitted.length / partition.expected) * 100),
            ),
      missingNames,
    };
  });
  const today = todayInTimezone(settings.timezone);
  const includeToday = deadlineWindow(
    new Date(),
    settings.timezone,
    "00:00",
    settings.reportDeadlineHourLocal,
  ).pastDue;
  const { trend, previousAverage } = completionWindows(series, today, includeToday);

  const weekly = buildCompletionTrend(
    7,
    submittersByDate,
    roster.length,
    settings.workingDays,
    settings.timezone,
    holidayDates,
  );
  const weeklyCompletionPercentage =
    weekly.length === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            weekly.reduce((sum, point) => sum + point.completionPercentage, 0) /
              weekly.length,
          ),
        );

  const standings: TeamMemberStanding[] = roster.map((member) => {
    const memberReports = [...(reportsByAuthor.get(member.id) ?? [])].sort(
      (a, b) => b.report_date.localeCompare(a.report_date),
    );
    const stats = computeReportStats(memberReports, settings.timezone, {
      workingDays: settings.workingDays,
      attendanceByDate: attendanceByAuthor.get(member.id),
      joinedOn: reportingStart(member, settings.timezone),
    });
    const tenure = computeTenureSubmissionRate(
      memberReports,
      reportingStart(member, settings.timezone),
      settings.workingDays,
      settings.timezone,
      attendanceByAuthor.get(member.id),
    );
    return {
      employeeId: member.id,
      fullName: member.full_name,
      designation: member.designation,
      avatar: member.avatar,
      streak: stats.currentStreak,
      completionPercentage: stats.completionPercentage,
      reportsThisMonth: stats.reportsThisMonth,
      reportsSubmitted: tenure.submitted,
      expectedWorkingDays: tenure.expected,
      submissionRate: tenure.rate,
      lastSubmittedDate: stats.lastSubmittedDate,
    };
  });

  const longestStreaks = [...standings]
    .sort((a, b) => b.streak - a.streak)
    .slice(0, LEADERBOARD_SIZE);

  // Only people who have missed something, and not someone who has just joined.
  const frequentlyMissing = standings
    .filter((member) => member.completionPercentage < 100 && member.expectedWorkingDays > 1)
    .sort((a, b) => a.completionPercentage - b.completionPercentage)
    .slice(0, LEADERBOARD_SIZE);

  return {
    trend,
    previousAverage,
    weeklyCompletionPercentage,
    longestStreaks,
    frequentlyMissing,
    recentActivity,
    memberStandings: standings,
  };
});
