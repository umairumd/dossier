// A simple hourly limit for pressing Continue on a link. Pure, so it can be
// checked in scripts/check-rules.ts.

const HOUR_MS = 60 * 60 * 1000;

export interface LinkWindow {
  startedAt: string | null;
  count: number;
}

/** True when another attempt is allowed in the current hour. */
export function withinHourlyLimit(window: LinkWindow, max: number, now: Date = new Date()): boolean {
  if (!window.startedAt) return true;
  if (now.getTime() - new Date(window.startedAt).getTime() >= HOUR_MS) return true;
  return window.count < max;
}

/** The window after one more attempt: a new hour starts when the last one is over. */
export function nextWindow(window: LinkWindow, now: Date = new Date()): { startedAt: string; count: number } {
  const fresh = !window.startedAt || now.getTime() - new Date(window.startedAt).getTime() >= HOUR_MS;
  return fresh
    ? { startedAt: now.toISOString(), count: 1 }
    : { startedAt: window.startedAt as string, count: window.count + 1 };
}
