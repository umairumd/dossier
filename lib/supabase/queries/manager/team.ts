import { AWAY_STATUSES } from "@/lib/helpers/report-stats";
import { cache } from "react";
import { REPORTING_MATCH } from "@/lib/supabase/queries/reporting-rule";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { loadActiveLeaveRemainingByProfile } from "@/lib/helpers/leave-balance";
import { todayInTimezone } from "@/lib/helpers/dates";
import { isJoinDay } from "@/lib/reports/join-day";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import type { AttendanceStatus } from "@/types/attendance";
import type { DailyReport } from "@/types/report";
import type { TeamMemberReport } from "@/types/team";

export interface TeamRosterMember {
  id: string;
  full_name: string;
  designation: string | null;
  is_remote: boolean;
  employment_type: "full_time" | "part_time";
  avatar_url: string | null;
  avatar: unknown | null;
  template_id: string | null;
  leave_balance: number;
  created_at: string;
  /** When they finished setting up; reports are expected from the day after. */
  onboarded_at?: string | null;
  date_of_birth?: string | null;
}

// A manager can always read their own profile, so a manager who has not
// been given a department yet would get a "team" of one: themselves. That is
// no team, and the pages show their "nobody yet" state instead.
function onlyMyself(rows: { id: string }[] | null, userId: string): boolean {
  return (rows ?? []).length === 1 && rows?.[0]?.id === userId;
}

/**
 * Ids of everyone in a department the signed-in person manages. RLS
 * already limits a manager's reads to these people, but an owner or admin
 * who also manages a department can read everyone, so the team is filtered
 * here as well. Null when they manage nothing.
 */
async function managedMemberIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string[] | null> {
  const { data: managed } = await supabase
    .from("department_managers")
    .select("department_id")
    .eq("profile_id", userId);
  const departmentIds = (managed ?? []).map((row) => row.department_id);
  if (departmentIds.length === 0) return null;
  const { data: members } = await supabase
    .from("profile_departments")
    .select("profile_id")
    .in("department_id", departmentIds);
  return [...new Set((members ?? []).map((row) => row.profile_id))];
}

// Everyone in the departments the signed-in person manages. Extracted so
// every manager query that needs "who's on my team" (today's status,
// insights, the plain team list) shares one definition.
export const getTeamRoster = cache(
  async (): Promise<TeamRosterMember[]> => {
    const supabase = await createClient();

    const user = await getAuthUser();

    if (!user) {
      return [];
    }

    const ids = await managedMemberIds(supabase, user.id);
    if (!ids || ids.length === 0) return [];

    const [{ data: employees, error }, remainingByProfile] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, full_name, designation, is_remote, employment_type, avatar_url, avatar, template_id, created_at, onboarded_at",
        )
        .in("id", ids)
        .eq("is_active", true)
        .is("archived_at", null)
        .order("full_name", { ascending: true }),
      loadActiveLeaveRemainingByProfile(supabase),
    ]);

    if (error) {
      throw new Error("Failed to load department employees.");
    }

    if (onlyMyself(employees, user.id)) return [];

    return (employees ?? []).map((row) => ({
      ...row,
      leave_balance: remainingByProfile.get(row.id) ?? 0,
    }));
  },
);

export const getTeamReportingRoster = cache(
  async (): Promise<TeamRosterMember[]> => {
    const supabase = await createClient();

    const user = await getAuthUser();

    if (!user) {
      return [];
    }

    const ids = await managedMemberIds(supabase, user.id);
    if (!ids || ids.length === 0) return [];

    // Archived employees are excluded — "not appear in active employee
    // lists" — their historical reports stay intact and remain visible
    // via report-history queries; only the live roster excludes them.
    const [{ data: employees, error }, remainingByProfile] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, full_name, designation, is_remote, employment_type, avatar_url, avatar, template_id, created_at, onboarded_at, date_of_birth",
        )
        .in("id", ids)
        .match(REPORTING_MATCH)
        .is("archived_at", null)
        .order("full_name", { ascending: true }),
      loadActiveLeaveRemainingByProfile(supabase),
    ]);

    if (error) {
      throw new Error("Failed to load department employees.");
    }

    if (onlyMyself(employees, user.id)) return [];

    return (employees ?? []).map((row) => ({
      ...row,
      leave_balance: remainingByProfile.get(row.id) ?? 0,
      date_of_birth: row.date_of_birth,
    }));
  },
);

export const getTeamEmployeeRoster = getTeamReportingRoster;

// Parameterized by date (defaults to today) so the same query backs both
// the dashboard's today-only snapshot and the Team Reports page's date
// filter — "today's reports" and "previous reports" are the same view at
// different dates, not two separate features. RLS
// (daily_reports_select_department_as_manager) scopes the reports read
// the same way the roster read is scoped.
export const getTeamReportsForDate = cache(
  async (date?: string): Promise<TeamMemberReport[]> => {
    const supabase = await createClient();
    const settings = await getOrganizationSettings();
    const reportDate = date ?? todayInTimezone(settings.timezone);

    const employees = await getTeamReportingRoster();

    if (employees.length === 0) {
      return [];
    }

    const employeeIds = employees.map((employee) => employee.id);

    const [
      { data: reports, error: reportsError },
      { data: attendanceRows, error: attendanceError },
    ] = await Promise.all([
      supabase
        .from("daily_reports")
        .select(
          "id, author_id, report_date, content, blockers, additional_notes, submitted_at, created_at, template_id, field_responses, field_snapshot",
        )
        .eq("report_date", reportDate),
      supabase
        .from("attendance_records")
        .select("profile_id, status")
        .eq("date", reportDate)
        .in("status", AWAY_STATUSES)
        .in("profile_id", employeeIds),
    ]);

    if (reportsError) {
      throw new Error("Failed to load reports for that date.");
    }

    if (attendanceError) {
      throw new Error("Failed to load attendance records for that date.");
    }

    const reportsByAuthor = new Map(
      ((reports as DailyReport[]) ?? []).map((report) => [
        report.author_id,
        report,
      ]),
    );
    const attendanceByProfile = new Map<string, AttendanceStatus>();
    for (const row of attendanceRows ?? []) {
      attendanceByProfile.set(
        row.profile_id as string,
        row.status as AttendanceStatus,
      );
    }

    return employees.map((employee) => {
      const attendanceStatus = attendanceByProfile.get(employee.id) ?? null;
      return {
        employeeId: employee.id,
        fullName: employee.full_name,
        designation: employee.designation,
        avatarUrl: employee.avatar_url,
        avatar: employee.avatar,
        dateOfBirth: employee.date_of_birth ?? null,
        isRemote: employee.is_remote,
        employment_type: employee.employment_type,
        attendanceStatus,
        isOnLeave:
          attendanceStatus === "leave" || attendanceStatus === "half_leave",
        report: reportsByAuthor.get(employee.id) ?? null,
        joinedToday: isJoinDay(employee, reportDate, settings.timezone),
      };
    });
  },
);
