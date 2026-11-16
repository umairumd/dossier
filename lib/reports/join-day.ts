// When someone is expected to start reporting.
//
// A person joins on the day they finish setting up their account
// (profiles.onboarded_at; created_at for accounts from before that column
// existed). That day is free: nobody is expected to have written a report
// before they could sign in, so on it they are never "missing", "missed" or
// "past due". Reports are expected from the day after. A report they do send
// on their first day still counts.
//
// Pure, so scripts/check-rules.ts can check it.

export interface JoinDates {
  onboarded_at?: string | null;
  created_at?: string | null;
}

/** The instant the person joined. */
export function joinedAt(row: JoinDates | null | undefined): string | null {
  return row?.onboarded_at ?? row?.created_at ?? null;
}

/** The calendar date (YYYY-MM-DD) an instant falls on in a time zone. */
export function dateKeyInTimezone(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/** The day the person joined, in the organization's time zone. Null when unknown. */
export function joinDay(row: JoinDates | null | undefined, timeZone: string): string | null {
  const at = joinedAt(row);
  return at ? dateKeyInTimezone(at, timeZone) : null;
}

/** True when `date` is the day the person joined. */
export function isJoinDay(row: JoinDates | null | undefined, date: string, timeZone: string): boolean {
  return joinDay(row, timeZone) === date;
}

/** The first day a report is expected: the day after they joined. Null when unknown. */
export function reportingStart(row: JoinDates | null | undefined, timeZone: string): string | null {
  const day = joinDay(row, timeZone);
  if (!day) return null;
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}
