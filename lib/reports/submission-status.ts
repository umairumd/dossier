// Submission status for daily reports. Null submissions are "pending" before
// the daily deadline and "missed" after — except historical report dates,
// which are never pending, and approved leave days, which are "on_leave".
import { todayInTimezone } from "@/lib/helpers/dates";

export type SubmissionStatus =
  | "on_time"
  | "late"
  | "missed"
  | "pending"
  | "on_leave"
  /** Marked absent in Attendance that day: no report was expected. */
  | "absent"
  | "off";

export const DEFAULT_REPORT_DEADLINE_HOUR_UTC = 17;

export interface DeadlineContext {
  deadlineHourUtc: number;
  deadlineHourLocal: number;
  timezone: string;
  workingDays: number[];
}

function localHourInTimezone(isoString: string, timezone: string): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    hourCycle: "h23",
  })
    .formatToParts(new Date(isoString))
    .find((part) => part.type === "hour")?.value;

  return parseInt(hour ?? "0", 10);
}

/** Local calendar date (YYYY-MM-DD) of an ISO timestamp in a timezone. */
function localDateInTimezone(isoString: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(isoString));
}

// Pure function — the deadline is a parameter, not a hardcoded constant,
// sourced from the organization_settings table. When ctx is provided,
// lateness is evaluated in the org timezone against the local deadline
// hour. Otherwise the UTC hour fallback is used.
//
// reportDate: when provided and not equal to today in the org timezone
// (or UTC without ctx), a null submission is always "missed" — never
// "pending". Prevents past-day gaps from flipping to Pending before
// today's deadline.
//
// isOnLeave: when true (approved leave covering the report date), status
// is always "on_leave" — never missed/pending for that day.
//
// isOffDay: when true and no report was submitted, status is "off" —
// never "missed". A submitted report on an off day is still on_time/late.
export function getSubmissionStatus(
  submittedAt: string | null,
  deadlineHourUtc: number = DEFAULT_REPORT_DEADLINE_HOUR_UTC,
  ctx?: DeadlineContext,
  reportDate?: string,
  isOnLeave?: boolean,
  isOffDay?: boolean,
): SubmissionStatus {
  if (isOnLeave) return "on_leave";

  if (!submittedAt) {
    // Off days: no report is fine, show "off" not "missed".
    if (isOffDay) return "off";

    if (reportDate) {
      const today = ctx
        ? todayInTimezone(ctx.timezone)
        : todayInTimezone("UTC");
      if (reportDate !== today) {
        return "missed";
      }
    }

    const hourNow = ctx
      ? localHourInTimezone(new Date().toISOString(), ctx.timezone)
      : new Date().getUTCHours();
    const deadlineHour = ctx ? ctx.deadlineHourLocal : deadlineHourUtc;
    return hourNow < deadlineHour ? "pending" : "missed";
  }

  // Sent on a later local day (after midnight) counts as late, whatever the hour.
  if (reportDate) {
    const sentOn = ctx
      ? localDateInTimezone(submittedAt, ctx.timezone)
      : submittedAt.slice(0, 10);
    if (sentOn > reportDate) {
      return "late";
    }
  }

  if (ctx) {
    const hour = localHourInTimezone(submittedAt, ctx.timezone);
    return hour >= ctx.deadlineHourLocal ? "late" : "on_time";
  }

  return new Date(submittedAt).getUTCHours() >= deadlineHourUtc
    ? "late"
    : "on_time";
}

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  on_time: "On time",
  late: "Late",
  missed: "Missed",
  pending: "Pending",
  on_leave: "On leave",
  absent: "Absent",
  off: "Day off",
};

/**
 * The status of one person on one day, as every roster shows it. On top of
 * getSubmissionStatus it knows about that person's own day:
 *   - a holiday or weekly off in Attendance is a day off, not "Missed";
 *   - marked absent means no report was expected: "Absent", not "Missed";
 *   - the day they joined is never "Missed".
 * A report that was sent always shows as on time or late.
 */
export function memberReportStatus(
  member: {
    submittedAt: string | null;
    attendanceStatus?: string | null;
    isOnLeave?: boolean;
    joinedToday?: boolean;
  },
  deadline: DeadlineContext,
  reportDate?: string,
  isOffDay?: boolean,
): SubmissionStatus {
  const personalDayOff = member.attendanceStatus === "holiday" || member.attendanceStatus === "weekly_off";
  const status = getSubmissionStatus(
    member.submittedAt,
    deadline.deadlineHourUtc,
    deadline,
    reportDate,
    member.isOnLeave,
    isOffDay || personalDayOff,
  );
  if (member.submittedAt) return status;
  if (member.attendanceStatus === "absent" && (status === "missed" || status === "pending")) return "absent";
  if (status === "missed" && member.joinedToday) return "pending";
  return status;
}
