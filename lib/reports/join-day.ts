// The day someone's account is created is a free day: nobody is expected to
// have written a report before they could sign in. On that date they are
// never "missing", "missed" or "past due"; a report they do send still
// counts. Pure, so scripts/check-rules.ts can check it.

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

/** True when `date` is the day the account was created, in the organization's time zone. */
export function isJoinDay(createdAt: string | null | undefined, date: string, timeZone: string): boolean {
  if (!createdAt) return false;
  return dateKeyInTimezone(createdAt, timeZone) === date;
}
