import { nextWindow } from "@/lib/links/limit";
import { startSessionFor } from "@/lib/links/session";
import { withinResetContinueLimit, type ResetState } from "@/lib/resets/state";
import { lookupPasswordReset } from "@/lib/resets/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

// Pressing Continue on a password reset link. Server only.
//
// The code in the link proves who the person is. If the reset is still good
// the server starts their session (lib/links/session.ts) and they go on to
// choose a password. The link is not used up here: it closes when the new
// password is saved (finishPasswordReset in lib/actions/auth.ts).

export type ContinueResetOutcome =
  | { ok: true }
  | { ok: false; reason: Exclude<ResetState, "valid"> | "unknown" | "busy" | "failed" };

export async function continuePasswordReset(code: string): Promise<ContinueResetOutcome> {
  const admin = createAdminClient();
  const reset = await lookupPasswordReset(admin, code);
  if (!reset) return { ok: false, reason: "unknown" };
  if (reset.state !== "valid") return { ok: false, reason: reset.state };

  const now = new Date();
  const window = { startedAt: reset.windowStartedAt, count: reset.windowCount };
  if (!withinResetContinueLimit(window, now)) {
    await admin.from("password_resets").update({ last_failure: "Too many attempts in an hour" }).eq("id", reset.id);
    return { ok: false, reason: "busy" };
  }
  const next = nextWindow(window, now);
  const counted = { window_started_at: next.startedAt, window_count: next.count };

  const session = await startSessionFor(admin, reset.profileId);
  if (!session.ok) {
    console.error("[reset] Continue failed:", session.error);
    await admin
      .from("password_resets")
      .update({ ...counted, last_failure: session.error.slice(0, 200) })
      .eq("id", reset.id);
    return { ok: false, reason: "failed" };
  }

  await admin
    .from("password_resets")
    .update({
      ...counted,
      continue_count: reset.continueCount + 1,
      last_continued_at: now.toISOString(),
      last_failure: null,
    })
    .eq("id", reset.id);
  return { ok: true };
}
