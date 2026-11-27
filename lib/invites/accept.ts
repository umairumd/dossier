import { rememberOrganization } from "@/lib/organizations/session-org";
import { createAdminClient } from "@/lib/supabase/admin";
import { withinContinueLimit, type InvitationState } from "@/lib/invites/state";
import { lookupInvitation } from "@/lib/invites/tokens";
import { nextWindow } from "@/lib/links/limit";
import { startSessionFor } from "@/lib/links/session";
import { setActiveOrganization } from "@/lib/organizations/active";

// Pressing Continue on an invitation. Server only.
//
// The code in the link proves who the person is. If the invitation is still
// good, the server starts their session there and then (lib/links/session.ts).
// The invitation itself is not used up: it stays good until the person
// finishes setup.

export type AcceptOutcome =
  | { ok: true; joinedExistingAccount: boolean }
  | { ok: false; reason: Exclude<InvitationState, "valid"> | "unknown" | "busy" | "failed" };

export async function acceptInvitation(code: string): Promise<AcceptOutcome> {
  const admin = createAdminClient();
  const invitation = await lookupInvitation(admin, code);
  if (!invitation) return { ok: false, reason: "unknown" };
  if (invitation.state !== "valid") return { ok: false, reason: invitation.state };

  const now = new Date();
  const window = { startedAt: invitation.windowStartedAt, count: invitation.windowCount };
  if (!withinContinueLimit(window, now)) {
    await admin.from("invitations").update({ last_failure: "Too many attempts in an hour" }).eq("id", invitation.id);
    return { ok: false, reason: "busy" };
  }
  const next = nextWindow(window, now);
  const counted = { window_started_at: next.startedAt, window_count: next.count };

  // The session that starts here acts in the invitation's organization (an
  // account may belong to others): the claims go in before the token is made.
  if (invitation.organizationId) {
    await setActiveOrganization(admin, invitation.userId, invitation.organizationId, invitation.profileId);
    await rememberOrganization(invitation.organizationId);
  }
  const session = await startSessionFor(admin, invitation.profileId);
  if (!session.ok) {
    console.error("[invite] Continue failed:", session.error);
    await admin
      .from("invitations")
      .update({ ...counted, last_failure: session.error.slice(0, 200) })
      .eq("id", invitation.id);
    return { ok: false, reason: "failed" };
  }

  await admin
    .from("invitations")
    .update({
      ...counted,
      continue_count: invitation.continueCount + 1,
      last_continued_at: now.toISOString(),
      last_failure: null,
      // An existing account has nothing to set up: Continue is the acceptance.
      ...(invitation.joinsExistingAccount ? { accepted_at: now.toISOString() } : {}),
    })
    .eq("id", invitation.id);
  return { ok: true, joinedExistingAccount: invitation.joinsExistingAccount };
}
