import { AWAY_STATUSES } from "@/lib/helpers/report-stats";
import { isJoinDay } from "@/lib/reports/join-day";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { cache } from "react";
import { REPORTING_MATCH } from "@/lib/supabase/queries/reporting-rule";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import type { AttendanceStatus } from "@/types/attendance";
import type { DailyReport } from "@/types/report";
import type { TeamMemberReport } from "@/types/team";

const REPORT_SELECT =
  "id, author_id, report_date, content, blockers, additional_notes, submitted_at, created_at, template_id, field_responses, field_snapshot";

export interface OrgMemberReport extends TeamMemberReport {
  departmentIds: string[];
  departmentNames: string[];
}

export interface OrgDepartment {
  id: string;
  name: string;
  /** Who manages it: their rows carry the M tag. */
  managerIds: string[];
}

export const getOrgRosterSize = cache(async (): Promise<number> => {
  const admin = await requireAdminUser();

  const adminClient = createAdminClient();
  const { count, error } = await adminClient
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", admin.organizationId)
    .match(REPORTING_MATCH)
    .is("archived_at", null);

  if (error) {
    throw new Error("Failed to load organization roster size.");
  }

  return count ?? 0;
});

export const getOrgReportsForDate = cache(
  async (
    date: string,
  ): Promise<{ members: OrgMemberReport[]; departments: OrgDepartment[] }> => {
    const admin = await requireAdminUser();

    const adminClient = createAdminClient();

    const [
      { data: employees, error: employeesError },
      { data: reports, error: reportsError },
      { data: departments, error: departmentsError },
      { data: attendanceRows, error: attendanceError },
      { data: memberships, error: membershipsError },
    ] = await Promise.all([
      adminClient
        .from("profiles")
        .select("id, full_name, designation, avatar_url, avatar, is_remote, employment_type, created_at, onboarded_at")
        .eq("organization_id", admin.organizationId)
        .match(REPORTING_MATCH)
        .is("archived_at", null)
        .order("full_name", { ascending: true }),
      adminClient
        .from("daily_reports")
        .select(REPORT_SELECT)
        .eq("report_date", date),
      adminClient
        .from("departments")
        .select("id, name, department_managers(profile_id)")
        .eq("organization_id", admin.organizationId)
        .is("archived_at", null)
        .order("name", { ascending: true }),
      adminClient
        .from("attendance_records")
        .select("profile_id, status")
        .eq("org_id", admin.organizationId)
        .eq("date", date)
        .in("status", AWAY_STATUSES),
      // All assignments, filtered to the roster below: one round, not two.
      adminClient.from("profile_departments").select("profile_id, department_id"),
    ]);

    if (employeesError) {
      throw new Error("Failed to load organization employees.");
    }

    if (reportsError) {
      throw new Error("Failed to load reports for that date.");
    }

    if (departmentsError) {
      throw new Error("Failed to load departments.");
    }

    if (attendanceError) {
      throw new Error("Failed to load attendance records for that date.");
    }

    const activeDepartments: OrgDepartment[] = (departments ?? []).map(
      (department) => ({
        id: department.id,
        name: department.name,
        managerIds: ((department.department_managers ?? []) as { profile_id: string }[]).map((row) => row.profile_id),
      }),
    );
    const activeDepartmentIds = new Set(activeDepartments.map((department) => department.id));
    const nameByDepartment = new Map(
      activeDepartments.map((department) => [department.id, department.name]),
    );

    const employeeIds = (employees ?? []).map((employee) => employee.id);
    const departmentIdsByProfile = new Map<string, string[]>();

    if (employeeIds.length > 0) {
      if (membershipsError) {
        throw new Error("Failed to load department assignments.");
      }

      const rosterIds = new Set(employeeIds);
      for (const row of memberships ?? []) {
        if (!rosterIds.has(row.profile_id) || !activeDepartmentIds.has(row.department_id)) {
          continue;
        }

        const ids = departmentIdsByProfile.get(row.profile_id) ?? [];
        ids.push(row.department_id);
        departmentIdsByProfile.set(row.profile_id, ids);
      }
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

    const joinTimeZone = (await getOrganizationSettings()).timezone;
    const members: OrgMemberReport[] = (employees ?? []).map((employee) => {
      const departmentIds = departmentIdsByProfile.get(employee.id) ?? [];
      const attendanceStatus = attendanceByProfile.get(employee.id) ?? null;

      return {
        employeeId: employee.id,
        fullName: employee.full_name,
        designation: employee.designation,
        avatarUrl: employee.avatar_url,
        avatar: employee.avatar,
        isRemote: employee.is_remote,
        employment_type: employee.employment_type,
        attendanceStatus,
        isOnLeave:
          attendanceStatus === "leave" || attendanceStatus === "half_leave",
        report: reportsByAuthor.get(employee.id) ?? null,
        joinedToday: isJoinDay(employee, date, joinTimeZone),
        departmentIds,
        departmentNames: departmentIds
          .map((id) => nameByDepartment.get(id))
          .filter((name): name is string => Boolean(name)),
      };
    });

    return { members, departments: activeDepartments };
  },
);
