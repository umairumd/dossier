import { cache } from "react";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import type { Profile } from "@/types/profile";

async function loadDepartmentAndSupervisorIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
): Promise<{
  department_ids: string[];
  managed_department_ids: string[];
  supervisor_ids: string[];
  is_supervisor: boolean;
}> {
  const [{ data: memberships }, { data: managed }, { data: supervisors }, { count: supervisedCount }] =
    await Promise.all([
      supabase
        .from("profile_departments")
        .select("department_id")
        .eq("profile_id", profileId),
      supabase
        .from("department_managers")
        .select("department_id")
        .eq("profile_id", profileId),
      supabase
        .from("member_supervisors")
        .select("supervisor_id")
        .eq("member_id", profileId),
      supabase
        .from("member_supervisors")
        .select("member_id", { count: "exact", head: true })
        .eq("supervisor_id", profileId),
    ]);

  return {
    department_ids: (memberships ?? []).map((row) => row.department_id),
    managed_department_ids: (managed ?? []).map((row) => row.department_id),
    supervisor_ids: (supervisors ?? []).map((row) => row.supervisor_id),
    is_supervisor: (supervisedCount ?? 0) > 0,
  };
}

async function loadDepartmentNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  departmentIds: string[],
): Promise<string[]> {
  if (departmentIds.length === 0) {
    return [];
  }

  const { data: departments } = await supabase
    .from("departments")
    .select("id, name")
    .in("id", departmentIds);

  const nameById = new Map(
    (departments ?? []).map((department) => [department.id, department.name]),
  );

  return departmentIds
    .map((id) => nameById.get(id))
    .filter((name): name is string => Boolean(name));
}

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();

  const user = await getAuthUser();

  if (!user) {
    return null;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select(
      "id, user_id, full_name, role, organization_id, is_active, client_access, finance, documents, activity_muted, has_onboarded, is_reporting, exclude_from_attendance, designation, is_remote, employment_type, avatar_url, avatar, template_id, date_of_birth, last_seen_at, created_at, onboarded_at, contract_start",
    )
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!profile) {
    return null;
  }

  const { department_ids, managed_department_ids, supervisor_ids, is_supervisor } =
    await loadDepartmentAndSupervisorIds(supabase, user.id);

  return {
    ...(profile as Omit<
      Profile,
      "department_ids" | "managed_department_ids" | "supervisor_ids" | "is_supervisor"
    >),
    department_ids,
    managed_department_ids,
    supervisor_ids,
    is_supervisor,
  };
});

export interface ProfileWithDepartment extends Profile {
  department_names: string[];
  /** Names of the departments this person manages. */
  managed_department_names: string[];
}

export const getCurrentProfileWithDepartment = cache(
  async (): Promise<ProfileWithDepartment | null> => {
    const profile = await getCurrentProfile();

    if (!profile) {
      return null;
    }

    const supabase = await createClient();
    const [department_names, managed_department_names] = await Promise.all([
      loadDepartmentNames(supabase, profile.department_ids),
      loadDepartmentNames(supabase, profile.managed_department_ids),
    ]);

    return { ...profile, department_names, managed_department_names };
  },
);

export const getCurrentUserEmail = cache(async (): Promise<string | null> => {
  const user = await getAuthUser();

  return user?.email ?? null;
});

/** Buddy recipes for notification actors. Missing ids are simply absent. */
export async function getAvatarsByProfileIds(
  ids: string[],
): Promise<Record<string, unknown>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, avatar").in("id", unique);
  const faces: Record<string, unknown> = {};
  for (const row of data ?? []) faces[row.id] = row.avatar;
  return faces;
}
