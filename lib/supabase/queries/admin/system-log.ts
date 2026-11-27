import { requireAdminUser } from "@/lib/supabase/require-admin";
import { isPlatformOperator } from "@/lib/platform/operators";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import {
  emailEntry,
  errorEntry,
  linkEntry,
  sortEntries,
  type EmailLogRow,
  type LinkFailureRow,
  type SystemEventRow,
  type SystemLogEntry,
  type SystemLogSummary,
} from "@/lib/system-log/entries";

// Everything behind Activity > System log: the email log, server errors and
// sign-in link problems of the last 30 days. Owners and admins only; read
// with the service role after that check, because reset links have no
// reader policy at all.

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30;
const DEFAULT_DAILY_CAP = 80;

export interface SystemLog {
  entries: SystemLogEntry[];
  summary: SystemLogSummary;
  /** False until the system_events migration has been run. */
  errorsRecorded: boolean;
  /** Server errors, platform emails and the shared allowance are shown only to platform operators. */
  platformView: boolean;
  windowDays: number;
}

export async function getSystemLog(): Promise<SystemLog> {
  const user = await requireAdminUser();
  const platformView = isPlatformOperator(user.email);
  const me = await getCurrentProfile();
  const organizationId = me?.organization_id ?? null;
  const admin = createAdminClient();
  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS).toISOString();
  const lastDay = new Date(now.getTime() - DAY_MS).toISOString();

  const emailsQuery = admin
    .from("email_log")
    .select("id, recipient, type, priority, subject, status, provider_id, error, dedupe_key, created_at, updated_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(300);

  const [emails, errors, invitations, resets] = await Promise.all([
    // This organization's emails. Ones that belong to no organization (error
    // alerts, tests) and server errors are the platform's, not any one
    // organization's: only platform operators see them.
    organizationId
      ? platformView
        ? emailsQuery.or(`organization_id.eq.${organizationId},organization_id.is.null`)
        : emailsQuery.eq("organization_id", organizationId)
      : platformView
        ? emailsQuery.is("organization_id", null)
        : Promise.resolve({ data: [], error: null }),
    platformView
      ? admin
          .from("system_events")
          .select("id, source, method, route_type, message, digest, count, first_seen_at, last_seen_at")
          .gte("last_seen_at", since)
          .order("last_seen_at", { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [], error: null }),
    organizationId
      ? admin
          .from("invitations")
          .select("id, profile_id, last_failure, continue_count, created_at, last_opened_at, last_continued_at, expires_at")
          .eq("organization_id", organizationId)
          .not("last_failure", "is", null)
          .gte("created_at", since)
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
    admin
      .from("password_resets")
      .select("id, profile_id, last_failure, continue_count, created_at, last_continued_at, expires_at")
      .not("last_failure", "is", null)
      .gte("created_at", since)
      .limit(50),
  ]);

  // Names for the link problems, kept to this organization.
  type LinkRow = {
    id: string;
    profile_id: string;
    last_failure: string;
    continue_count: number | null;
    created_at: string;
    last_opened_at?: string | null;
    last_continued_at: string | null;
    expires_at: string;
    link: "invitation" | "reset";
  };
  const linkRows: LinkRow[] = [
    ...((invitations.data ?? []) as unknown as Omit<LinkRow, "link">[]).map((row) => ({ ...row, link: "invitation" as const })),
    ...((resets.data ?? []) as unknown as Omit<LinkRow, "link">[]).map((row) => ({ ...row, link: "reset" as const })),
  ];
  const personIds = [...new Set(linkRows.map((row) => row.profile_id as string))];
  const { data: people } =
    personIds.length > 0 && organizationId
      ? await admin.from("profiles").select("id, full_name").eq("organization_id", organizationId).in("id", personIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const names = new Map((people ?? []).map((person) => [person.id as string, person.full_name as string | null]));

  const linkFailures: LinkFailureRow[] = linkRows
    .filter((row) => names.has(row.profile_id as string))
    .map((row) => ({
      id: row.id as string,
      link: row.link,
      personName: names.get(row.profile_id as string) ?? null,
      lastFailure: row.last_failure as string,
      continueCount: Number(row.continue_count ?? 0),
      at: [row.last_continued_at, row.last_opened_at, row.created_at]
        .filter((value): value is string => typeof value === "string")
        .sort()
        .reverse()[0],
      expiresAt: row.expires_at as string,
    }));

  const emailRows = (emails.data ?? []) as EmailLogRow[];
  const errorRows = (errors.data ?? []) as SystemEventRow[];
  const entries = sortEntries([
    ...emailRows.map((row) => emailEntry(row, now)),
    ...errorRows.map(errorEntry),
    ...linkFailures.map(linkEntry),
  ]);

  const recentEmails = emailRows.filter((row) => row.created_at >= lastDay);
  const cap = Number.parseInt(process.env.EMAIL_DAILY_CAP ?? "", 10);
  return {
    entries,
    summary: {
      emailsSent: recentEmails.filter((row) => row.status === "sent").length,
      emailsNotSent: recentEmails.filter((row) => row.status !== "sent" && row.status !== "sending").length,
      errors: errorRows.filter((row) => row.last_seen_at >= lastDay).reduce((total, row) => total + row.count, 0),
      allowanceUsed: recentEmails.filter((row) => row.status === "sent" || row.status === "sending").length,
      allowance: Number.isFinite(cap) && cap > 0 ? cap : DEFAULT_DAILY_CAP,
    },
    errorsRecorded: !errors.error,
    platformView,
    windowDays: WINDOW_DAYS,
  };
}
