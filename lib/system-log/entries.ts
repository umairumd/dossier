// Turns raw rows (email_log, system_events, invitations, password_resets)
// into the lines the System log page shows: what happened, whether it is a
// problem, what it means in plain words, and the technical details behind
// it. Pure, so scripts/check-rules.ts can check it.

export type SystemLogKind = "email" | "error" | "link";
/** ok: worked. problem: needs looking at. held: deliberately not sent. pending: still in progress. */
export type SystemLogStatus = "ok" | "problem" | "held" | "pending";

export interface SystemLogEntry {
  id: string;
  kind: SystemLogKind;
  status: SystemLogStatus;
  /** ISO time used for ordering. */
  at: string;
  title: string;
  /** Short label for the badge, e.g. "Sent", "Failed". */
  statusLabel: string;
  /** What it means and what to do, in plain words. */
  explanation: string;
  /** Text the search box matches against. */
  search: string;
  details: { label: string; value: string }[];
}

const EMAIL_LABELS: Record<string, string> = {
  invite: "Invitation",
  password_reset: "Password reset",
  password_changed: "Password changed notice",
  notice_ack: "Announcement to acknowledge",
  error_alert: "Error alert",
  test: "Test email",
};

export function emailTypeLabel(type: string): string {
  return EMAIL_LABELS[type] ?? type.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

export interface EmailLogRow {
  id: string;
  recipient: string;
  type: string;
  priority: string;
  subject: string;
  status: string;
  provider_id: string | null;
  error: string | null;
  dedupe_key: string | null;
  created_at: string;
  updated_at: string;
}

/** An email still marked "sending" after this long never got an answer from Resend. */
const STUCK_AFTER_MS = 5 * 60 * 1000;

function explainEmailFailure(error: string | null): string {
  const reason = (error ?? "").toLowerCase();
  if (reason.includes("timed out") || reason.includes("could not reach")) {
    return "Resend could not be reached, even after a second try. Nothing was sent. Send it again; if it keeps happening, check status.resend.com.";
  }
  if (reason.includes("domain") && (reason.includes("verif") || reason.includes("not allowed"))) {
    return "Resend refused it because the sending domain is not verified. Check the domain in Resend > Domains and the EMAIL_FROM setting in Vercel.";
  }
  if (reason.includes("api key") || reason.includes("unauthorized") || reason.includes("401") || reason.includes("403")) {
    return "Resend refused the API key. Check RESEND_API_KEY in Vercel: it may have been deleted or replaced.";
  }
  if (reason.includes("rate") || reason.includes("too many") || reason.includes("429")) {
    return "Resend was receiving too many requests at that moment and refused it twice. Send it again.";
  }
  if (reason.includes("quota") || reason.includes("limit")) {
    return "Resend's sending limit for the plan was reached (100 a day, 3,000 a month on the free plan). It will work again when the limit resets.";
  }
  if (reason.includes("invalid") && reason.includes("to")) {
    return "Resend rejected the address. Check the person's email for a typo and send it again.";
  }
  return "Resend did not accept the email, so it was not sent. The reason it gave is under Details. Send it again once that is fixed.";
}

export function emailEntry(row: EmailLogRow, now: Date = new Date()): SystemLogEntry {
  const label = emailTypeLabel(row.type);
  let status: SystemLogStatus = "ok";
  let statusLabel = "Sent";
  let explanation = "Resend accepted the email for delivery. If the person can't find it, ask them to check spam; the Resend id under Details shows what happened to it in Resend > Emails.";

  if (row.status === "failed") {
    status = "problem";
    statusLabel = "Failed";
    explanation = explainEmailFailure(row.error);
  } else if (row.status === "skipped_cap") {
    status = "held";
    statusLabel = "Held back";
    explanation = "Not sent: the day's allowance for non-urgent email had been used, which keeps room for invitations and password resets. It is not retried. The person still sees it inside Dossier.";
  } else if (row.status === "skipped_config") {
    status = "problem";
    statusLabel = "Not set up";
    explanation = "Not sent: email is not configured on this deployment. RESEND_API_KEY and EMAIL_FROM must both be set in Vercel.";
  } else if (row.status === "sending") {
    const stuck = now.getTime() - new Date(row.created_at).getTime() > STUCK_AFTER_MS;
    status = stuck ? "problem" : "pending";
    statusLabel = stuck ? "No answer" : "Sending";
    explanation = stuck
      ? "The email was handed to Resend but no answer was recorded, usually because the server was stopped mid-send. It may or may not have gone out: check Resend > Emails for this address, then send it again if it is missing."
      : "Being sent right now.";
  }

  const details = [
    { label: "Type", value: `${label} (${row.type})` },
    { label: "To", value: row.recipient },
    { label: "Subject", value: row.subject },
    { label: "Priority", value: row.priority === "essential" ? "Essential: never held back" : "Normal: held back when the day's allowance is used" },
    { label: "Status", value: row.status },
  ];
  if (row.error) details.push({ label: "Reason given", value: row.error });
  if (row.provider_id) details.push({ label: "Resend id", value: row.provider_id });
  if (row.dedupe_key) details.push({ label: "Sent once per", value: row.dedupe_key });
  details.push({ label: "Log id", value: row.id });

  return {
    id: `email:${row.id}`,
    kind: "email",
    status,
    at: row.created_at,
    title: `${label} to ${row.recipient}`,
    statusLabel,
    explanation,
    search: `${label} ${row.type} ${row.recipient} ${row.subject} ${row.error ?? ""}`.toLowerCase(),
    details,
  };
}

export interface SystemEventRow {
  id: string;
  source: string;
  method: string | null;
  route_type: string | null;
  message: string;
  digest: string | null;
  count: number;
  first_seen_at: string;
  last_seen_at: string;
}

export function errorEntry(row: SystemEventRow): SystemLogEntry {
  const times = row.count === 1 ? "once" : `${row.count} times`;
  const details = [
    { label: "Where", value: `${row.method ?? "GET"} ${row.source}${row.route_type ? ` (${row.route_type})` : ""}` },
    { label: "Message", value: row.message },
    { label: "Happened", value: `${times} that day` },
    { label: "First seen", value: row.first_seen_at },
    { label: "Last seen", value: row.last_seen_at },
  ];
  if (row.digest) details.push({ label: "Reference", value: row.digest });
  details.push({ label: "Log id", value: row.id });
  return {
    id: `error:${row.id}`,
    kind: "error",
    status: "problem",
    at: row.last_seen_at,
    title: `Error on ${row.source}`,
    statusLabel: row.count > 1 ? `Error · ${row.count}×` : "Error",
    explanation: `Something failed on the server while handling this page or action, ${times} that day. The person saw an error screen or a "something went wrong" message. ${
      row.digest
        ? "Search the Vercel logs for the reference under Details to see the full error."
        : "The full error is in the Vercel logs around the time shown."
    }`,
    search: `error ${row.source} ${row.message} ${row.digest ?? ""}`.toLowerCase(),
    details,
  };
}

export interface LinkFailureRow {
  id: string;
  /** Which kind of link failed. */
  link: "invitation" | "reset";
  personName: string | null;
  lastFailure: string;
  continueCount: number;
  at: string;
  expiresAt: string;
}

export function linkEntry(row: LinkFailureRow): SystemLogEntry {
  const what = row.link === "invitation" ? "Invitation link" : "Password reset link";
  const who = row.personName?.trim() || "someone";
  const busy = /too many/i.test(row.lastFailure);
  return {
    id: `link:${row.link}:${row.id}`,
    kind: "link",
    status: "problem",
    at: row.at,
    title: `${what} problem for ${who}`,
    statusLabel: busy ? "Too many tries" : "Sign-in failed",
    explanation: busy
      ? `Continue was pressed more than 12 times in an hour on this link, so it paused. It works again after an hour; ${row.link === "invitation" ? "or send a new invitation from Invitations" : "or they can ask for a new reset link"}.`
      : `The link was valid, but Supabase would not start the session when Continue was pressed. The reason it gave is under Details. ${
          row.link === "invitation"
            ? "Ask them to press Continue again, or send a new invitation."
            : "Ask them to press Continue again, or request a new link."
        }`,
    search: `${what} ${who} ${row.lastFailure}`.toLowerCase(),
    details: [
      { label: "Person", value: who },
      { label: "Reason given", value: row.lastFailure },
      { label: "Successful sign-ins with this link", value: String(row.continueCount) },
      { label: "Link expires", value: row.expiresAt },
      { label: "Log id", value: row.id },
    ],
  };
}

export interface SystemLogSummary {
  /** In the last 24 hours. */
  emailsSent: number;
  emailsNotSent: number;
  errors: number;
  /** Emails counted against the day's allowance, and the allowance. */
  allowanceUsed: number;
  allowance: number;
}

/** Newest first. */
export function sortEntries(entries: SystemLogEntry[]): SystemLogEntry[] {
  return [...entries].sort((a, b) => b.at.localeCompare(a.at));
}
