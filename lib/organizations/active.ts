// Which organization a session acts in. The choice lives in the account's
// app_metadata as two claims, active_org and active_profile, so it rides in
// the session token: the database reads the same claim in
// current_organization_id(), and lib/supabase/server.ts reads it for the
// app. Server only.
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface Membership {
  profileId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: string;
  isActive: boolean;
}

/** Every organization this account belongs to, active profiles first, then by name. */
export async function membershipsOf(admin: AdminClient, userId: string): Promise<Membership[]> {
  const { data } = await admin
    .from("profiles")
    .select("id, organization_id, role, is_active, archived_at, organizations!profiles_organization_id_fkey(name, slug)")
    .eq("user_id", userId)
    .is("archived_at", null)
    .not("organization_id", "is", null);
  type Row = { id: string; organization_id: string; role: string; is_active: boolean; organizations: { name: string; slug: string } | { name: string; slug: string }[] | null };
  return ((data ?? []) as unknown as Row[])
    .map((row) => {
      const org = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
      return { profileId: row.id, organizationId: row.organization_id, organizationName: org?.name ?? "", organizationSlug: org?.slug ?? "", role: row.role, isActive: row.is_active };
    })
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.organizationName.localeCompare(b.organizationName));
}

/** Writes the claims. The session must be refreshed afterwards to pick them up. */
export async function setActiveOrganization(admin: AdminClient, userId: string, organizationId: string, profileId: string): Promise<boolean> {
  const { data: account } = await admin.auth.admin.getUserById(userId);
  const current = (account?.user?.app_metadata ?? {}) as Record<string, unknown>;
  if (current.active_org === organizationId && current.active_profile === profileId) return true;
  const { error } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...current, active_org: organizationId, active_profile: profileId },
  });
  if (error) console.error("[organizations] Could not set the active organization:", error.message);
  return !error;
}

/** Drops the claims when they point at a membership that no longer exists. */
export async function clearActiveOrganizationIf(admin: AdminClient, userId: string, organizationId: string): Promise<void> {
  const { data: account } = await admin.auth.admin.getUserById(userId);
  const current = (account?.user?.app_metadata ?? {}) as Record<string, unknown>;
  if (current.active_org !== organizationId) return;
  const next = { ...current };
  delete next.active_org;
  delete next.active_profile;
  await admin.auth.admin.updateUserById(userId, { app_metadata: next });
}
