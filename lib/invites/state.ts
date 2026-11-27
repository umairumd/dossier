// What an invitation link is worth right now. Pure, so it can be checked in
// scripts/check-rules.ts.

import { withinHourlyLimit, type LinkWindow } from "../links/limit";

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
  invitation: { expiresAt: string; revokedAt: string | null; acceptedAt?: string | null },
  person: { hasOnboarded: boolean; isActive: boolean; archivedAt: string | null },
  now: Date = new Date(),
): InvitationState {
  // Finished wins: an old link opened after joining says "sign in", whatever
  // else has happened to it since. An invitation that was accepted is
  // finished; so is one for a person who finished onboarding before it was
  // accepted (links from before acceptance was recorded). An existing account
  // added to another organization has onboarded already, so there the
  // acceptance is what counts.
  if (invitation.acceptedAt) return "finished";
  if (person.hasOnboarded && invitation.acceptedAt === undefined) return "finished";
  if (!person.isActive || person.archivedAt) return "closed";
  if (invitation.revokedAt) return "revoked";
  if (new Date(invitation.expiresAt).getTime() <= now.getTime()) return "expired";
  return "valid";
}

/** True when another Continue is allowed in the current hour. */
export function withinContinueLimit(window: LinkWindow, now: Date = new Date()): boolean {
  return withinHourlyLimit(window, INVITE_CONTINUES_PER_HOUR, now);
}
