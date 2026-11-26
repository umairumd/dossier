import { AWAY_STATUSES } from "@/lib/helpers/report-stats";
import { reportingStart } from "@/lib/reports/join-day";
import { cache } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import { dateNDaysAgo, todayInTimezone } from "@/lib/helpers/dates";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import {
  buildCompletionTrend,
  buildSubmittersByDate,
} from "@/lib/helpers/completion-trend";
import type { CompletionTrendPoint } from "@/types/team-insights";
import type {
  DepartmentListItem,
  DepartmentManager,
  DepartmentMember,
  ManagerCandidate,
} from "@/types/department";

// Logs the full Supabase error (message/code/details/hint are silent
// failure modes if dropped — "duplicate key", "permission denied", and
// "column does not exist" all surface as the same generic message
// otherwise) and throws a friendly error for the UI, with the original
// error attached via `cause` so the stack trace and full error object are
// still inspectable from wherever this is caught/logged upstream.
function logAndThrow(userMessage: string, error: PostgrestError): never {
  console.error(userMessage, {
    message: error.message,
    code: error.code,
    details: error.details,
    hint: error.hint,
  });
  throw new Error(userMessage, { cause: error });
}

export const getAllDepartments = cache(
  async (): Promise<DepartmentListItem[]> => {
    await requireAdminUser();

    const supabase = await createClient();

    // Departments and member counts don't depend on each other: fetch together.
    const [
      { data: departments, error: departmentsError },
      { data: memberships, error: countsError },
      { data: managerRows },
    ] = await Promise.all([
      supabase
        .from("departments")
        .select("id, name, organization_id, archived_at, created_at, template_id")
        .order("name", { ascending: true }),
      supabase
        .from("profile_departments")
        .select("department_id, profiles(id, full_name, avatar, archived_at, is_active)"),
      supabase
        .from("department_managers")
        .select("department_id, profiles(id, full_name, avatar, archived_at, is_active)"),
    ]);

    if (departmentsError) {
      logAndThrow("Failed to load departments.", departmentsError);
    }

    if (countsError) {
      logAndThrow("Failed to load department employee counts.", countsError);
    }

    type MemberProfile = {
      id: string;
      full_name: string;
      avatar: unknown | null;
      archived_at: string | null;
      is_active: boolean;
    };
    const countByDepartment = new Map<string, number>();
    const membersByDepartment = new Map<string, { id: string; name: string; avatar: unknown | null }[]>();
    for (const row of memberships ?? []) {
      const embedded = row.profiles as unknown as MemberProfile | MemberProfile[] | null;
      const profile = Array.isArray(embedded) ? embedded[0] : embedded;
      if (!profile || profile.archived_at || !profile.is_active) {
        continue;
      }
      countByDepartment.set(
        row.department_id,
        (countByDepartment.get(row.department_id) ?? 0) + 1,
      );
      const list = membersByDepartment.get(row.department_id) ?? [];
      list.push({ id: profile.id, name: profile.full_name, avatar: profile.avatar });
      membersByDepartment.set(row.department_id, list);
    }

    const managersByDepartment = new Map<string, { id: string; full_name: string; avatar: unknown | null }[]>();
    for (const row of managerRows ?? []) {
      const embedded = row.profiles as unknown as MemberProfile | MemberProfile[] | null;
      const profile = Array.isArray(embedded) ? embedded[0] : embedded;
      if (!profile || profile.archived_at || !profile.is_active) continue;
      const list = managersByDepartment.get(row.department_id) ?? [];
      list.push({ id: profile.id, full_name: profile.full_name, avatar: profile.avatar });
      managersByDepartment.set(row.department_id, list);
    }

    interface DepartmentRow {
      id: string;
      name: string;
      organization_id: string | null;
      archived_at: string | null;
      created_at: string;
      template_id: string | null;
    }

    return (
      (departments as unknown as DepartmentRow[]) ?? []
    ).map((department) => {
      const managers = (managersByDepartment.get(department.id) ?? []).sort((a, b) => a.full_name.localeCompare(b.full_name));
      return {
      id: department.id,
      name: department.name,
      organization_id: department.organization_id,
      managers,
      manager_name: managers.length ? managers.map((m) => m.full_name).join(", ") : null,
      employee_count: countByDepartment.get(department.id) ?? 0,
      members: (membersByDepartment.get(department.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      archived_at: department.archived_at,
      created_at: department.created_at,
      template_id: department.template_id,
      };
    });
  },
);

// Anyone active can manage a department; being a manager is the assignment itself.
export const getManagerCandidates = cache(
  async (): Promise<ManagerCandidate[]> => {
    await requireAdminUser();

    const supabase = await createClient();

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("is_active", true)
      .is("archived_at", null)
      .order("full_name", { ascending: true });

    if (error) {
      logAndThrow("Failed to load manager candidates.", error);
    }

    return data ?? [];
  },
);

// Used by archiveDepartment to enforce "no active employees still
// assigned" before allowing the archive.
export const countActiveDepartmentMembers = async (
  departmentId: string,
): Promise<number> => {
  await requireAdminUser();

  const supabase = await createClient();

  const { data: rows, error } = await supabase
    .from("profile_departments")
    .select("profile_id, profiles(archived_at)")
    .eq("department_id", departmentId);

  if (error) {
    logAndThrow("Failed to check department membership.", error);
  }

  return (rows ?? []).filter((row) => {
    const embedded = row.profiles as unknown as
      | { archived_at: string | null }
      | { archived_at: string | null }[]
      | null;
    const profile = Array.isArray(embedded) ? embedded[0] : embedded;
    return !profile?.archived_at;
  }).length;
};

export interface DepartmentDetailData {
  id: string;
  name: string;
  archived_at: string | null;
  organization_id: string | null;
  created_at: string;
  template_id: string | null;
  managers: DepartmentManager[];
  members: DepartmentMember[];
  submittedAtByMemberId: Record<string, string>;
  onLeaveMemberIds: string[];
  trend: CompletionTrendPoint[];
}

export const getDepartmentDetail = cache(
  async (departmentId: string): Promise<DepartmentDetailData | null> => {
    await requireAdminUser();

    const supabase = await createClient();

    const { data: department, error: departmentError } = await supabase
      .from("departments")
      .select("id, name, organization_id, archived_at, created_at, template_id")
      .eq("id", departmentId)
      .maybeSingle();

    if (departmentError) {
      logAndThrow("Failed to load department.", departmentError);
    }

    if (!department) {
      return null;
    }

    const { data: memberships, error: membersError } = await supabase
      .from("profile_departments")
      .select(
        "profiles(id, full_name, designation, is_remote, employment_type, is_active, archived_at, has_onboarded, is_reporting, avatar, created_at, onboarded_at)",
      )
      .eq("department_id", departmentId);

    if (membersError) {
      logAndThrow("Failed to load department members.", membersError);
    }

    type EmbeddedProfile = {
      id: string;
      full_name: string;
      designation: string | null;
      is_remote: boolean;
      employment_type: "full_time" | "part_time";
      is_active: boolean;
      archived_at: string | null;
      has_onboarded: boolean;
      is_reporting: boolean;
      avatar: unknown | null;
      created_at: string;
      onboarded_at?: string | null;
    };
    const settings = await getOrganizationSettings();
    // A person only counts from the day after they joined.
    const joinedOn = new Map<string, string>();

    const members: DepartmentMember[] = [];
    for (const row of memberships ?? []) {
      const embedded = row.profiles as unknown as
        | EmbeddedProfile
        | EmbeddedProfile[]
        | null;
      const profile = Array.isArray(embedded) ? embedded[0] : embedded;
      if (!profile || profile.archived_at || !profile.is_active) {
        continue;
      }
      joinedOn.set(profile.id, reportingStart(profile, settings.timezone) ?? profile.created_at.slice(0, 10));
      members.push({
        id: profile.id,
        full_name: profile.full_name,
        avatar: profile.avatar,
        designation: profile.designation,
        is_remote: profile.is_remote,
        employment_type: profile.employment_type,
        has_onboarded: profile.has_onboarded,
        is_reporting: profile.is_reporting,
      });
    }

    members.sort((a, b) => a.full_name.localeCompare(b.full_name));

    const memberIds = members.map((member) => member.id);
    const submittedAtByMemberId: Record<string, string> = {};
    const onLeaveMemberIds: string[] = [];
    let trend: CompletionTrendPoint[] = buildCompletionTrend(7, new Map(), 0);

    if (memberIds.length > 0) {
      const today = todayInTimezone(settings.timezone);
      const [
        { data: todayReports, error: todayError },
        { data: trendReports, error: trendError },
        { data: leaveRows, error: leaveError },
      ] = await Promise.all([
          supabase
            .from("daily_reports")
            .select("author_id, submitted_at")
            .eq("report_date", today)
            .in("author_id", memberIds),
          supabase
            .from("daily_reports")
            .select("author_id, report_date")
            .gte("report_date", dateNDaysAgo(59))
            .in("author_id", memberIds),
          supabase
            .from("attendance_records")
            .select("profile_id")
            .eq("date", today)
            .in("status", AWAY_STATUSES)
            .in("profile_id", memberIds),
        ]);

      if (todayError) {
        logAndThrow("Failed to load today's department reports.", todayError);
      }
      if (trendError) {
        logAndThrow("Failed to load department report trend.", trendError);
      }
      if (leaveError) {
        logAndThrow("Failed to load leave records for today.", leaveError);
      }

      for (const report of todayReports ?? []) {
        if (report.submitted_at) {
          submittedAtByMemberId[report.author_id] = report.submitted_at;
        }
      }

      for (const row of leaveRows ?? []) {
        onLeaveMemberIds.push(row.profile_id);
      }

      // 60 days: the page shows the last 30 and compares with the 30 before.
      trend = buildCompletionTrend(
        60,
        buildSubmittersByDate(trendReports ?? []),
        members.length,
        settings.workingDays,
        settings.timezone,
      ).map((point) => {
        const expected = members.filter(
          (member) => (joinedOn.get(member.id) ?? "") <= point.date,
        ).length;
        return {
          ...point,
          expected,
          completionPercentage:
            expected === 0
              ? 0
              : Math.min(100, Math.round(((point.submitted ?? 0) / expected) * 100)),
        };
      });
    }

    const { data: managerRows } = await supabase
      .from("department_managers")
      .select("profiles(id, full_name, designation, avatar, archived_at, is_active)")
      .eq("department_id", departmentId);
    const managers = (managerRows ?? [])
      .map((row) => {
        const embedded = row.profiles as unknown as (DepartmentManager & { archived_at: string | null; is_active: boolean }) | (DepartmentManager & { archived_at: string | null; is_active: boolean })[] | null;
        return Array.isArray(embedded) ? embedded[0] : embedded;
      })
      .filter((m): m is DepartmentManager & { archived_at: string | null; is_active: boolean } => Boolean(m) && !m!.archived_at && m!.is_active)
      .map(({ id, full_name, designation, avatar }) => ({ id, full_name, designation, avatar }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));

    return {
      id: department.id,
      name: department.name,
      archived_at: department.archived_at,
      organization_id: department.organization_id,
      created_at: department.created_at,
      template_id: department.template_id,
      managers,
      members,
      submittedAtByMemberId,
      onLeaveMemberIds,
      trend,
    };
  },
);
