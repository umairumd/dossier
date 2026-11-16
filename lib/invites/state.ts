// What an invitation link is worth right now. Pure, so it can be checked in
// scripts/check-rules.ts.

export const INVITE_LINK_DAYS = 7;
/** Continue presses allowed per link per hour. */
export const INVITE_CONTINUES_PER_HOUR = 12;

export type InvitationState =
  /** Continue will sign the person in and take them to setup. */
  | "valid"
  /** The person has already set up their account: send them to sign in. */
  | "finished"
  | "expired"
  | "revoked"
  /** The account was deactivated or archived. */
  | "closed";

export function invitationState(
  invitation: { expiresAt: string; revokedAt: string | null },
  person: { hasOnboarded: boolean; isActive: boolean; archivedAt: string | null },
  now: Date = new Date(),
): InvitationState {
  // Finished wins: an old link opened after joining says "sign in", whatever
  // else has happened to it since.
  if (person.hasOnboarded) return "finished";
  if (!person.isActive || person.archivedAt) return "closed";
  if (invitation.revokedAt) return "revoked";
  if (new Date(invitation.expiresAt).getTime() <= now.getTime()) return "expired";
  return "valid";
}

/** True when another Continue is allowed in the current hour. */
export function withinContinueLimit(
  window: { startedAt: string | null; count: number },
  now: Date = new Date(),
): boolean {
  if (!window.startedAt) return true;
  const elapsed = now.getTime() - new Date(window.startedAt).getTime();
  if (elapsed >= 60 * 60 * 1000) return true;
  return window.count < INVITE_CONTINUES_PER_HOUR;
}
