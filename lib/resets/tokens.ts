import { codePattern, fingerprint, newCode } from "@/lib/links/codes";
import { RESET_LINK_MINUTES, resetState, type ResetState } from "@/lib/resets/state";
import type { createAdminClient } from "@/lib/supabase/admin";

// Password reset records (public.password_resets). Server only: the code in
// the link is the proof of who is asking.

type AdminClient = ReturnType<typeof createAdminClient>;

/** Reset codes start with this, so old Supabase-token links can still be told apart. */
export const RESET_PREFIX = "rst_";
const CODE = codePattern(RESET_PREFIX);

export function isResetCode(value: string): boolean {
  return CODE.test(value);
}

/** Makes a reset for someone and returns the code for their link. */
export async function createPasswordReset(admin: AdminClient, profileId: string): Promise<string | null> {
  const code = newCode(RESET_PREFIX);
  const { error } = await admin.from("password_resets").insert({
    profile_id: profileId,
    token_hash: fingerprint(code),
    expires_at: new Date(Date.now() + RESET_LINK_MINUTES * 60 * 1000).toISOString(),
  });
  if (error) {
    console.error("[reset] Could not record the reset:", error.message);
    return null;
  }
  return code;
}

/** How many reset links this account was given in the last hour. Null if it can't be read. */
export async function countRecentResets(admin: AdminClient, profileId: string): Promise<number | null> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await admin
    .from("password_resets")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profileId)
    .gte("created_at", since);
  return error ? null : (count ?? 0);
}

export interface ResetLookup {
  id: string;
  profileId: string;
  state: ResetState;
  windowStartedAt: string | null;
  windowCount: number;
  continueCount: number;
}

/** Finds the reset a code belongs to and says what it is worth now. */
export async function lookupPasswordReset(admin: AdminClient, code: string): Promise<ResetLookup | null> {
  if (!isResetCode(code)) return null;
  const { data: row } = await admin
    .from("password_resets")
    .select("id, profile_id, expires_at, used_at, window_started_at, window_count, continue_count")
    .eq("token_hash", fingerprint(code))
    .maybeSingle();
  if (!row) return null;
  const { data: person } = await admin
    .from("profiles")
    .select("is_active, archived_at")
    .eq("id", row.profile_id)
    .maybeSingle();
  if (!person) return null;
  return {
    id: row.id as string,
    profileId: row.profile_id as string,
    state: resetState(
      { expiresAt: row.expires_at as string, usedAt: row.used_at as string | null },
      { isActive: Boolean(person.is_active), archivedAt: person.archived_at as string | null },
    ),
    windowStartedAt: row.window_started_at as string | null,
    windowCount: Number(row.window_count ?? 0),
    continueCount: Number(row.continue_count ?? 0),
  };
}

/** Closes every reset link a person still has, once they have a new password. */
export async function closePasswordResetsFor(admin: AdminClient, profileId: string): Promise<void> {
  const { error } = await admin
    .from("password_resets")
    .update({ used_at: new Date().toISOString() })
    .eq("profile_id", profileId)
    .is("used_at", null);
  if (error) console.error("[reset] Could not close reset links:", error.message);
}
