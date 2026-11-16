import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { withinContinueLimit, type InvitationState } from "@/lib/invites/state";
import { lookupInvitation } from "@/lib/invites/tokens";

// Pressing Continue on an invitation. Server only.
//
// The code in the link proves who the person is. If the invitation is still
// good, the server asks Supabase for a one-time sign-in token for that
// account and uses it straight away, in this same request, to start the
// session. The Supabase token never leaves the server and lives for a moment,
// so nothing can expire it, replace it or spend it first. The invitation
// itself is not used up: it stays good until the person finishes setup.

export type AcceptOutcome =
  | { ok: true }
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
  const freshWindow =
    !window.startedAt || now.getTime() - new Date(window.startedAt).getTime() >= 60 * 60 * 1000;

  const fail = async (message: string): Promise<AcceptOutcome> => {
    console.error("[invite] Continue failed:", message);
    await admin
      .from("invitations")
      .update({
        last_failure: message.slice(0, 200),
        window_started_at: freshWindow ? now.toISOString() : window.startedAt,
        window_count: freshWindow ? 1 : window.count + 1,
      })
      .eq("id", invitation.id);
    return { ok: false, reason: "failed" };
  };

  const { data: account, error: accountError } = await admin.auth.admin.getUserById(invitation.profileId);
  const email = account?.user?.email;
  if (accountError || !email) return fail(accountError?.message ?? "The account has no email address");

  // Two kinds of one-time token can start a session. Try the plain sign-in
  // link first and fall back to the recovery link, in case the project has
  // one of them turned off.
  const supabase = await createClient();
  let lastError = "Could not start the session";
  for (const type of ["magiclink", "recovery"] as const) {
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type, email });
    const tokenHash = link?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      lastError = linkError?.message ?? "Supabase returned no token";
      continue;
    }
    const { error: verifyError } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!verifyError) {
      await admin
        .from("invitations")
        .update({
          continue_count: invitation.continueCount + 1,
          last_continued_at: now.toISOString(),
          window_started_at: freshWindow ? now.toISOString() : window.startedAt,
          window_count: freshWindow ? 1 : window.count + 1,
          last_failure: null,
        })
        .eq("id", invitation.id);
      return { ok: true };
    }
    lastError = verifyError.message;
  }
  return fail(lastError);
}
