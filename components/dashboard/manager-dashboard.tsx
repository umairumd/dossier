import { isJoinDay, reportingStart } from "@/lib/reports/join-day";
import { Suspense } from "react";
import { LeaveBalanceCardSkeleton } from "@/components/attendance/skeletons";
import { getTodayReport, getReportStatsData } from "@/lib/supabase/queries/reports";
import { getOrgTemplatesWithFields, resolveTemplate } from "@/lib/supabase/queries/templates";
import { getTeamReportsForDate } from "@/lib/supabase/queries/manager/team";
import { getTeamInsights } from "@/lib/supabase/queries/manager/insights";
import { getDeadlineContext } from "@/lib/supabase/queries/organization-settings";
import { getReportCommentCounts } from "@/lib/supabase/queries/report-comments";
import {
  getActiveLeaveBalance,
  getAttendanceSettings,
} from "@/lib/supabase/queries/attendance";
import { getMyForYouNotices } from "@/lib/supabase/queries/notices";
import { getAutoNotices } from "@/lib/notices/auto";
import { getMyOpenTasks } from "@/lib/supabase/queries/tasks";
import { getForYouNotifications, getMyNotifications } from "@/lib/supabase/queries/notifications";
import { getAvatarsByProfileIds, type ProfileWithDepartment } from "@/lib/supabase/queries/profile";
import { getHomeDay, getMyAttendanceHistory } from "@/lib/supabase/queries/home";
import { getMyRewardStats, getMyUnlocks } from "@/lib/actions/avatar";
import { formatHourLabel } from "@/lib/helpers/dates";
import {
  buildAttendanceStatusMap,
  computeReportStats,
  formatInCount,
  partitionReporters,
} from "@/lib/helpers/report-stats";
import type { AttendanceStatus } from "@/types/attendance";
import { DashboardHero } from "@/components/dashboard/dashboard-hero";
import type { HeroPanelId } from "@/components/dashboard/hero-controller";
import { HomeActivityCard } from "@/components/dashboard/home-activity-card";
import { HomeLeaveBalance } from "@/components/dashboard/home-leave-balance";
import { CompletionLineChart } from "@/components/analytics/completion-line-chart";
import { getLeaveUntilByProfile } from "@/lib/supabase/queries/leave-until";
import { TeamHighlights } from "@/components/manager/team-highlights";
import {
  CompletionChartSkeleton,
  HomeActivitySkeleton,
  HomeHeroSkeleton,
  TeamHighlightsSkeleton,
} from "@/components/shared/skeletons";

// Each card fetches its own data and streams in behind its own skeleton.
// Shared queries are cache()-wrapped and run once per request. The cards sit
// inside the hero's boundary: they all start fetching at once, but none can
// appear before the hero does.
export function ManagerDashboard({
  profile,
  initialPanel,
}: {
  profile: ProfileWithDepartment;
  initialPanel: HeroPanelId | null;
}) {
  const chart = <CompletionChartSkeleton />;
  const highlights = <TeamHighlightsSkeleton stacked />;
  const activity = <HomeActivitySkeleton />;

  return (
    <div className="flex flex-col gap-6">
      <Suspense
        fallback={
          <>
            <HomeHeroSkeleton stats={2} />
            <div className={HOME_PAIR}>
              {chart}
              {highlights}
            </div>
            <LeaveBalanceCardSkeleton />
            {activity}
          </>
        }
      >
        <ManagerHero profile={profile} initialPanel={initialPanel} />
        <div className={HOME_PAIR}>
          <Suspense fallback={chart}>
            <TeamCompletionSection />
          </Suspense>
          <Suspense fallback={highlights}>
            <TeamHighlightsSection />
          </Suspense>
        </div>
        <Suspense fallback={<LeaveBalanceCardSkeleton />}>
          <LeaveBalanceSection profile={profile} />
        </Suspense>
        <Suspense fallback={activity}>
          <TeamActivitySection profileId={profile.id} />
        </Suspense>
      </Suspense>
    </div>
  );
}

// Two cards side by side on a wide screen, one above the other on a phone.
const HOME_PAIR = "grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch [&>*]:min-w-0";

async function LeaveBalanceSection({ profile }: { profile: ProfileWithDepartment }) {
  // Leave doesn't apply to someone left out of attendance.
  if (profile.exclude_from_attendance) return null;
  const leaveBalance = await getActiveLeaveBalance(profile.id);
  return (
    <HomeLeaveBalance
      balance={leaveBalance}
      profileId={profile.id}
      orgId={profile.organization_id ?? ""}
      contractStart={profile.contract_start}
    />
  );
}

function teamCounts(
  members: {
    report: unknown;
    attendanceStatus?: AttendanceStatus | null;
    joinedToday?: boolean;
  }[],
  orgOffDay = false,
) {
  const partition = partitionReporters(
    members.map((member, index) => ({
      id: String(index),
      hasReport: member.report != null,
      attendanceStatus: member.attendanceStatus ?? null,
      joinedToday: member.joinedToday,
    })),
    { orgOffDay },
  );
  return {
    teamSize: partition.expected,
    submittedToday: partition.submitted.length,
    missingToday: partition.missing.length,
    awayToday: partition.away.length,
  };
}

async function ManagerHero({
  profile,
  initialPanel,
}: {
  profile: ProfileWithDepartment;
  initialPanel: HeroPanelId | null;
}) {
  // Dependent queries are chained inside one Promise.all, so each chain
  // starts as soon as its input is ready instead of after every other query.
  const dayP = getHomeDay();
  const membersP = getTeamReportsForDate();
  const forYouP = getForYouNotifications();
  const noticesP = getMyForYouNotices();
  const autoNoticesP = getAutoNotices();
  const tasksP = getMyOpenTasks();

  const [
    day,
    members,
    forYou,
    todayReport,
    template,
    orgTemplates,
    statsRows,
    attendanceRows,
    notifications,
    rewardStats,
    unlocks,
    attendanceSettings,
    commentCounts,
    leaveUntil,
    actorAvatars,
  ] = await Promise.all([
    dayP,
    membersP,
    forYouP,
    getTodayReport(),
    resolveTemplate(profile.id, profile.department_ids),
    getOrgTemplatesWithFields(),
    getReportStatsData(),
    getMyAttendanceHistory(),
    getMyNotifications(),
    getMyRewardStats(),
    getMyUnlocks(),
    getAttendanceSettings(),
    membersP.then((team) =>
      getReportCommentCounts(team.flatMap((member) => (member.report ? [member.report.id] : []))),
    ),
    Promise.all([membersP, dayP]).then(([team, d]) =>
      getLeaveUntilByProfile(
        team.filter((member) => member.attendanceStatus === "leave").map((member) => member.employeeId),
        d.todayDate,
      ),
    ),
    forYouP.then((notes) =>
      getAvatarsByProfileIds(
        notes.flatMap((note) =>
          note.entity_type === "employee" && note.entity_id ? [note.entity_id] : [],
        ),
      ),
    ),
  ]);
  const [notices, autoNotices, openTasks] = await Promise.all([noticesP, autoNoticesP, tasksP]);

  const { settings, todayDate, isOffDay, onFullDayLeave } = day;
  const { teamSize, submittedToday, missingToday, awayToday } = teamCounts(
    members,
    isOffDay,
  );
  const isBirthday = profile.date_of_birth?.slice(5, 10) === todayDate.slice(5, 10);
  const reportStats = computeReportStats(statsRows, settings.timezone, {
    workingDays: settings.workingDays,
    attendanceByDate: buildAttendanceStatusMap(attendanceRows),
    joinedOn: reportingStart(profile, settings.timezone),
  });
  const currentStreak = reportStats.currentStreak;
  const unread = notifications
    .filter((note) => note.read_at == null)
    .map((note) => ({ type: note.type, created_at: note.created_at }));

  // Context line is team status only — report/off-day actions live in
  // HeroReportStatus below the divider.
  let contextLine: string;
  if (members.length === 0) {
    contextLine = "No team members assigned yet";
  } else if (teamSize === 0 && awayToday > 0) {
    contextLine = "Your team is on leave today";
  } else if (missingToday === 0) {
    contextLine = `Your entire team has submitted today`;
  } else {
    contextLine = `${formatInCount(submittedToday, teamSize, awayToday)} today`;
  }

  // The hero reveals itself once its buddies are drawn (see DashboardHero).
  return (
    <div className="flex flex-col gap-6">
      <DashboardHero
        userId={profile.id}
        name={profile.full_name}
        designation={profile.designation}
        departmentNames={profile.department_names}
        avatar={profile.avatar}
        hasReport={!!todayReport}
        isOffDay={isOffDay}
        onFullDayLeave={onFullDayLeave}
        isBirthday={isBirthday}
        orgDate={todayDate}
        timeZone={settings.timezone}
        deadlineHourLocal={settings.reportDeadlineHourLocal}
        currentStreak={currentStreak}
        submissionRate={reportStats.completionPercentage}
        teamComplete={missingToday === 0 && teamSize > 0}
        unread={unread}
        notifications={forYou}
        notices={notices}
        autoNotices={autoNotices}
        openTasks={openTasks}
        actorAvatars={actorAvatars}
        rewardStats={rewardStats}
        unlocks={unlocks}
        asOf={new Date().toISOString()}
        contextLine={contextLine}
        isReporting={profile.is_reporting}
        initialPanel={initialPanel}
        todayReport={todayReport}
        template={template ?? undefined}
        shiftFulltimeStart={attendanceSettings.shiftFulltimeStart}
        joinedToday={isJoinDay(profile, todayDate, settings.timezone)}
        team={{
          label: "Team today",
          members: members.map((member) => ({
            ...member,
            leaveUntil: leaveUntil[member.employeeId] ?? null,
          })),
          commentCounts,
          teamPageHref: "/team-reports",
          orgOffDay: isOffDay,
          templates: orgTemplates,
          deadline: getDeadlineContext(settings),
          viewerRole: profile.role,
          currentUserId: profile.id,
        }}
        stats={[
          { label: "Team size", value: String(members.length) },
          { label: "Away today", value: String(awayToday) },
        ]}
      />
    </div>
  );
}

async function TeamCompletionSection() {
  const [insights, day] = await Promise.all([getTeamInsights(), getHomeDay()]);
  return (
    <div className="rise-in h-full [&>*]:h-full">
      <CompletionLineChart
        title="Team completion"
        trend={insights.trend}
        previousAverage={insights.previousAverage}
        today={day.todayDate}
      />
    </div>
  );
}

async function TeamHighlightsSection() {
  const insights = await getTeamInsights();
  return (
    <div className="rise-in h-full">
      <TeamHighlights
        stacked
        longestStreaks={insights.longestStreaks}
        frequentlyMissing={insights.frequentlyMissing}
      />
    </div>
  );
}

async function TeamActivitySection({ profileId }: { profileId: string }) {
  const [insights, members, day] = await Promise.all([
    getTeamInsights(),
    getTeamReportsForDate(),
    getHomeDay(),
  ]);
  const { teamSize, submittedToday, awayToday } = teamCounts(
    members,
    day.isOffDay,
  );
  return (
    <HomeActivityCard
      mode="team"
      className="rise-in"
      items={insights.recentActivity}
      timeZone={day.settings.timezone}
      today={{
        date: day.todayDate,
        submitted: submittedToday,
        expected: day.isOffDay ? 0 : teamSize,
        away: day.isOffDay ? 0 : awayToday,
        deadlineLabel: formatHourLabel(day.settings.reportDeadlineHourLocal),
        deadlinePassed: day.deadlinePassed,
      }}
      days={insights.trend}
      currentUserId={profileId}
    />
  );
}
