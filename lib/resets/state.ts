// What a password reset link is worth right now. Pure, so it can be checked
// in scripts/check-rules.ts.

import { withinHourlyLimit, type LinkWindow } from "../links/limit";

export const RESET_LINK_MINUTES = 60;
/** Reset emails one account can be sent per hour. */
export const RESET_REQUESTS_PER_HOUR = 3;
/** Continue presses allowed per link per hour. */
export const RESET_CONTINUES_PER_HOUR = 12;

export type ResetState =
  /** Continue will sign the person in to choose a new password. */
  | "valid"
  /** A new password was chosen with this link, or with another one since. */
  | "used"
  | "expired"
  /** The account was deactivated or archived. */
  | "closed";

export function resetState(
  reset: { expiresAt: string; usedAt: string | null },
  person: { isActive: boolean; archivedAt: string | null },
  now: Date = new Date(),
): ResetState {
  if (!person.isActive || person.archivedAt) return "closed";
  if (reset.usedAt) return "used";
  if (new Date(reset.expiresAt).getTime() <= now.getTime()) return "expired";
  return "valid";
}

/** True when the account may be sent another reset email this hour. */
export function canRequestReset(sentInLastHour: number): boolean {
  return sentInLastHour < RESET_REQUESTS_PER_HOUR;
}

/** True when another Continue is allowed in the current hour. */
export function withinResetContinueLimit(window: LinkWindow, now: Date = new Date()): boolean {
  return withinHourlyLimit(window, RESET_CONTINUES_PER_HOUR, now);
}
