import { codePattern, fingerprint, newCode } from "@/lib/links/codes";
import type { createAdminClient } from "@/lib/supabase/admin";
import { INVITE_LINK_DAYS, invitationState, type InvitationState } from "@/lib/invites/state";

// Invitation records (public.invitations). Server only: every caller has
// either checked the requester is an owner or admin, or is handling the
// link itself, where the code in the link is the proof.

type AdminClient = ReturnType<typeof createAdminClient>;

/** New-style codes start with this, so old Supabase-token links can still be told apart. */
export const INVITE_PREFIX = "inv_";
const CODE = codePattern(INVITE_PREFIX);

export function isInviteCode(value: string): boolean {
  return CODE.test(value);
}

/** Makes an invitation for someone and returns the code for their link. */
export async function createInvitation(
  admin: AdminClient,
  params: { profileId: string; organizationId: string; createdBy: string | null },
): Promise<string | null> {
  const code = newCode(INVITE_PREFIX);
  const expiresAt = new Date(Date.now() + INVITE_LINK_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await admin.from("invitations").insert({
    organization_id: params.organizationId,
    profile_id: params.profileId,
    token_hash: fingerprint(code),
    created_by: params.createdBy,
    expires_at: expiresAt,
  });
  if (error) {
    console.error("[invite] Could not record the invitation:", error.message);
    return null;
  }
  return code;
}

export interface InvitationLookup {
  id: string;
  profileId: string;
  state: InvitationState;
  windowStartedAt: string | null;
  windowCount: number;
  continueCount: number;
  expiresAt: string;
  /** For greeting the person on the invitation page. */
  fullName: string | null;
  organizationName: string | null;
  /** The account behind the invited profile. */
  userId: string;
  organizationId: string | null;
  /** An account that already exists on Dossier, added to another organization: no onboarding, Continue is the whole acceptance. */
  joinsExistingAccount: boolean;
}

/** Finds the invitation a code belongs to and says what it is worth now. */
export async function lookupInvitation(admin: AdminClient, code: string): Promise<InvitationLookup | null> {
  if (!isInviteCode(code)) return null;
  const { data: row } = await admin
    .from("invitations")
    .select("id, profile_id, expires_at, revoked_at, accepted_at, window_started_at, window_count, continue_count")
    .eq("token_hash", fingerprint(code))
    .maybeSingle();
  if (!row) return null;
  const { data: person } = await admin
    .from("profiles")
    .select("user_id, has_onboarded, is_active, archived_at, full_name, organization_id")
    .eq("id", row.profile_id)
    .maybeSingle();
  if (!person) return null;
  const { data: organization } = person.organization_id
    ? await admin.from("organizations").select("name").eq("id", person.organization_id).maybeSingle()
    : { data: null };
  return {
    expiresAt: row.expires_at as string,
    fullName: (person.full_name as string | null) ?? null,
    organizationName: (organization?.name as string | undefined)?.trim() || null,
    id: row.id as string,
    profileId: row.profile_id as string,
    userId: (person.user_id as string | undefined) ?? (row.profile_id as string),
    organizationId: (person.organization_id as string | null) ?? null,
    joinsExistingAccount: Boolean(person.has_onboarded) && !row.accepted_at,
    state: invitationState(
      { expiresAt: row.expires_at as string, revokedAt: row.revoked_at as string | null, acceptedAt: (row.accepted_at as string | null) ?? null },
      {
        hasOnboarded: Boolean(person.has_onboarded),
        isActive: Boolean(person.is_active),
        archivedAt: person.archived_at as string | null,
      },
    ),
    windowStartedAt: row.window_started_at as string | null,
    windowCount: Number(row.window_count ?? 0),
    continueCount: Number(row.continue_count ?? 0),
  };
}

/** Counts a page view of the link. Never throws: it is only for the Invitations page. */
export async function noteInvitationOpened(admin: AdminClient, invitationId: string): Promise<void> {
  try {
    const { data } = await admin.from("invitations").select("open_count").eq("id", invitationId).maybeSingle();
    await admin
      .from("invitations")
      .update({ open_count: Number(data?.open_count ?? 0) + 1, last_opened_at: new Date().toISOString() })
      .eq("id", invitationId);
  } catch (error) {
    console.error("[invite] Could not count the open:", error);
  }
}

/** Cancels every link a person still has (wrong address, email changed). */
export async function revokeInvitationsFor(admin: AdminClient, profileId: string): Promise<void> {
  const { error } = await admin
    .from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("profile_id", profileId)
    .is("revoked_at", null)
    .is("accepted_at", null);
  if (error) console.error("[invite] Could not cancel links:", error.message);
}

/** Marks a person's links as used once they have finished setting up. */
export async function completeInvitationsFor(admin: AdminClient, profileId: string): Promise<void> {
  const { error } = await admin
    .from("invitations")
    .update({ accepted_at: new Date().toISOString() })
    .eq("profile_id", profileId)
    .is("accepted_at", null);
  if (error) console.error("[invite] Could not close links:", error.message);
}

export interface InvitationStatus {
  /** How the newest link stands: sent, opened, expired or cancelled. */
  state: "sent" | "opened" | "expired" | "revoked";
  sentAt: string;
  expiresAt: string;
  openCount: number;
  lastOpenedAt: string | null;
  continueCount: number;
  lastFailure: string | null;
}

/** The newest link for each person, for the Invitations page. */
export async function getInvitationStatuses(
  admin: AdminClient,
  profileIds: string[],
): Promise<Record<string, InvitationStatus>> {
  if (profileIds.length === 0) return {};
  const { data, error } = await admin
    .from("invitations")
    .select("profile_id, created_at, expires_at, revoked_at, open_count, last_opened_at, continue_count, last_failure")
    .in("profile_id", profileIds)
    .order("created_at", { ascending: false });
  // Before the migration is run there is no table: show no status rather than fail the page.
  if (error) return {};
  const now = Date.now();
  const statuses: Record<string, InvitationStatus> = {};
  for (const row of data ?? []) {
    const id = row.profile_id as string;
    const live = !row.revoked_at && new Date(row.expires_at as string).getTime() > now;
    const existing = statuses[id];
    // Prefer the newest link that still works; fall back to the newest of all.
    if (existing && (existing.state === "sent" || existing.state === "opened" || !live)) continue;
    statuses[id] = {
      state: row.revoked_at
        ? "revoked"
        : !live
          ? "expired"
          : Number(row.open_count ?? 0) > 0
            ? "opened"
            : "sent",
      sentAt: row.created_at as string,
      expiresAt: row.expires_at as string,
      openCount: Number(row.open_count ?? 0),
      lastOpenedAt: (row.last_opened_at as string | null) ?? null,
      continueCount: Number(row.continue_count ?? 0),
      lastFailure: (row.last_failure as string | null) ?? null,
    };
  }
  return statuses;
}
