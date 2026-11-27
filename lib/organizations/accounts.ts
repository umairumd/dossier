// A profile is a person IN an organization; the account (auth.users) behind
// it may belong to other organizations too. Anything that talks to Supabase
// Auth about "this employee" goes through here, so a ban, an email change
// or a delete never reaches further than this organization meant.
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface AccountLink {
  /** The auth.users id. */
  userId: string;
  /** The account's other, non-archived profiles (other organizations). */
  othersActive: number;
  /** All other profiles, archived or not. */
  othersTotal: number;
}

export async function accountFor(admin: AdminClient, profileId: string): Promise<AccountLink | null> {
  const { data: profile } = await admin.from("profiles").select("user_id").eq("id", profileId).maybeSingle();
  const userId = (profile?.user_id as string | undefined) ?? null;
  if (!userId) return null;
  const { data: others } = await admin.from("profiles").select("id, is_active, archived_at").eq("user_id", userId).neq("id", profileId);
  const rows = (others ?? []) as { id: string; is_active: boolean; archived_at: string | null }[];
  return {
    userId,
    othersActive: rows.filter((r) => r.is_active && !r.archived_at).length,
    othersTotal: rows.length,
  };
}

/**
 * Bans or unbans the ACCOUNT only when this organization is the last place
 * it is active: someone deactivated here but still working elsewhere keeps
 * signing in, and the profile's own is_active keeps them out of here.
 */
export async function setAccountAccess(admin: AdminClient, profileId: string, active: boolean, banDuration: string): Promise<{ ok: boolean }> {
  const link = await accountFor(admin, profileId);
  if (!link) return { ok: false };
  if (!active && link.othersActive > 0) return { ok: true };
  const { error } = await admin.auth.admin.updateUserById(link.userId, { ban_duration: active ? "none" : banDuration });
  return { ok: !error };
}

/** Removes the profile; the account goes only when this was its last profile. */
export async function deleteProfileOrAccount(admin: AdminClient, profileId: string): Promise<{ ok: boolean; accountDeleted: boolean }> {
  const link = await accountFor(admin, profileId);
  if (!link) return { ok: false, accountDeleted: false };
  if (link.othersTotal === 0) {
    const { error } = await admin.auth.admin.deleteUser(link.userId);
    return { ok: !error, accountDeleted: !error };
  }
  const { error } = await admin.from("profiles").delete().eq("id", profileId);
  return { ok: !error, accountDeleted: false };
}
