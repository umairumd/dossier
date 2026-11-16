import { createAdminClient } from "../supabase/admin";
import { renderEmailHtml, renderEmailText, type EmailContent } from "./layout";

// The one door every email leaves through: Resend, with a row in email_log.
//
// Most code should not call this directly. Describe the email once in
// lib/email/catalog.ts and send it with sendMail() / sendMailToPeople() from
// lib/email/mailer.ts.
//
// Server only: it uses the service-role client and the Resend API key. It
// must not live in a "use server" file (everything exported from one can be
// called from the browser) and must never be imported by a client component.
//
// It never throws. An email is a side effect of something else (an invite,
// an announcement), and that something else must not fail because mail did.
// Call it inside after() from next/server so it doesn't slow the action.
//
// What it looks after:
//   - "normal" emails stop for the day once EMAIL_DAILY_CAP have gone out
//     in the last 24 hours (default 80; Resend's free plan allows 100 a
//     day), leaving room for the ones below.
//   - "essential" emails (invites, password resets) are always attempted.
//   - With a dedupeKey, the same email is sent at most once, ever.
//   - Several emails at once go to Resend in one request (up to 100), so an
//     announcement to forty people is one call, not forty.
//   - A busy or briefly unreachable Resend gets one more try. Each request
//     carries an idempotency key, so the retry cannot send anything twice.

export type EmailPriority = "essential" | "normal";

export interface SendEmailInput {
  to: string;
  subject: string;
  content: EmailContent;
  /** What the email is, e.g. "invite". Stored in email_log.type. */
  type: string;
  priority?: EmailPriority;
  organizationId?: string | null;
  profileId?: string | null;
  /** Same key = same email: a second send is skipped. */
  dedupeKey?: string;
}

export type SendEmailStatus =
  | "sent"
  | "failed"
  | "skipped_cap"
  | "skipped_config"
  | "skipped_duplicate"
  | "invalid";

export interface SendEmailResult {
  ok: boolean;
  status: SendEmailStatus;
  /** Resend's id for the message, when it was sent. */
  providerId?: string;
  error?: string;
}

const RESEND_URL = "https://api.resend.com/emails";
const RESEND_BATCH_URL = "https://api.resend.com/emails/batch";
/** Resend takes at most this many emails in one batch request. */
const BATCH_SIZE = 100;
const TIMEOUT_MS = 10_000;
const DEFAULT_DAILY_CAP = 80;
const DAY_MS = 24 * 60 * 60 * 1000;
const UNIQUE_VIOLATION = "23505";
const EMAIL_PATTERN = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

function dailyCap(): number {
  const parsed = Number.parseInt(process.env.EMAIL_DAILY_CAP ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DAILY_CAP;
}

/** True when the Resend key and the From address are both set. */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

/** Sends one email. */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const [result] = await sendEmails([input]);
  return result;
}

interface Ready {
  index: number;
  rowId: string;
  to: string;
  subject: string;
  content: EmailContent;
}

/** Sends several emails together. Results come back in the same order. */
export async function sendEmails(inputs: SendEmailInput[]): Promise<SendEmailResult[]> {
  const results: SendEmailResult[] = inputs.map(() => ({ ok: false, status: "failed" }));
  if (inputs.length === 0) return results;

  try {
    const admin = createAdminClient();
    const configured = isEmailConfigured();

    const cleaned = inputs.map((input) => {
      const to = input.to.trim().toLowerCase();
      const subject = input.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 300);
      const valid = EMAIL_PATTERN.test(to) && to.length <= 320 && Boolean(subject);
      return { input, to, subject, valid, priority: input.priority ?? ("normal" as EmailPriority) };
    });

    // How many "normal" emails today's allowance still has room for.
    let room = Number.POSITIVE_INFINITY;
    if (configured && cleaned.some((item) => item.valid && item.priority === "normal")) {
      const since = new Date(Date.now() - DAY_MS).toISOString();
      const { count, error: countError } = await admin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .in("status", ["sent", "sending"])
        .gte("created_at", since);
      // If the count can't be read, hold back rather than risk the quota.
      room = countError ? 0 : Math.max(0, dailyCap() - (count ?? 0));
    }

    // Decided in order, so which emails fit under the cap does not depend on timing.
    const planned = cleaned.map((item) => {
      if (!item.valid) return { ...item, status: "invalid" as const };
      if (!configured) return { ...item, status: "skipped_config" as const };
      if (item.priority === "essential") return { ...item, status: "sending" as const };
      if (room <= 0) return { ...item, status: "skipped_cap" as const };
      room -= 1;
      return { ...item, status: "sending" as const };
    });

    const ready: Ready[] = [];
    await Promise.all(
      planned.map(async (item, index) => {
        if (item.status === "invalid") {
          results[index] = { ok: false, status: "invalid", error: "Invalid recipient or subject." };
          return;
        }
        const { data: row, error: insertError } = await admin
          .from("email_log")
          .insert({
            organization_id: item.input.organizationId ?? null,
            profile_id: item.input.profileId ?? null,
            recipient: item.to,
            type: item.input.type,
            priority: item.priority,
            subject: item.subject,
            status: item.status,
            dedupe_key: item.input.dedupeKey ?? null,
            error: item.status === "skipped_config" ? "RESEND_API_KEY or EMAIL_FROM is not set." : null,
          })
          .select("id")
          .single();

        if (insertError || !row) {
          if (insertError?.code === UNIQUE_VIOLATION) {
            results[index] = { ok: true, status: "skipped_duplicate" };
            return;
          }
          // No log row means no cap and no record: don't send.
          console.error("[email] Could not write email_log:", insertError?.message);
          results[index] = { ok: false, status: "failed", error: "Could not record the email." };
          return;
        }
        if (item.status !== "sending") {
          if (item.status === "skipped_config") {
            console.warn(`[email] Not configured; skipped "${item.input.type}" to ${item.to}.`);
          }
          results[index] = { ok: false, status: item.status };
          return;
        }
        ready.push({ index, rowId: row.id as string, to: item.to, subject: item.subject, content: item.input.content });
      }),
    );
    ready.sort((a, b) => a.index - b.index);

    for (let start = 0; start < ready.length; start += BATCH_SIZE) {
      const chunk = ready.slice(start, start + BATCH_SIZE);
      const outcomes = await deliver(chunk);
      await Promise.all(
        chunk.map(async (item, position) => {
          const outcome = outcomes[position];
          await admin
            .from("email_log")
            .update({
              status: outcome.ok ? "sent" : "failed",
              provider_id: outcome.providerId ?? null,
              error: outcome.error ?? null,
              updated_at: new Date().toISOString(),
            })
            .eq("id", item.rowId);
          if (!outcome.ok) {
            console.error(`[email] "${inputs[item.index].type}" to ${item.to} failed:`, outcome.error);
          }
          results[item.index] = outcome.ok
            ? { ok: true, status: "sent", providerId: outcome.providerId }
            : { ok: false, status: "failed", error: outcome.error };
        }),
      );
    }
    return results;
  } catch (error) {
    console.error("[email] Unexpected error:", error);
    return results.map((result) =>
      result.status === "failed" && !result.error ? { ...result, error: "Unexpected error." } : result,
    );
  }
}

type Outcome = { ok: boolean; providerId?: string; error?: string };

function payload(item: Ready) {
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  return {
    from: process.env.EMAIL_FROM!.trim(),
    to: [item.to],
    subject: item.subject,
    html: renderEmailHtml(item.content),
    text: renderEmailText(item.content),
    ...(replyTo ? { reply_to: replyTo } : {}),
  };
}

/** One email goes to /emails, several go to /emails/batch in a single request. */
async function deliver(items: Ready[]): Promise<Outcome[]> {
  const single = items.length === 1;
  const response = await post(
    single ? RESEND_URL : RESEND_BATCH_URL,
    single ? payload(items[0]) : items.map(payload),
    // The log row's id: the same request sent again is recognised by Resend.
    `dossier-${single ? "" : "batch-"}${items[0].rowId}`,
  );
  if (!response.ok) return items.map(() => ({ ok: false, error: response.error }));

  if (single) {
    const id = (response.body as { id?: string } | null)?.id;
    return [id ? { ok: true, providerId: id } : { ok: false, error: "Resend returned no id." }];
  }
  const list = (response.body as { data?: { id?: string }[] } | null)?.data;
  if (!Array.isArray(list) || list.length !== items.length) {
    return items.map(() => ({ ok: false, error: "Resend's reply did not match what was sent." }));
  }
  return list.map((entry) => (entry?.id ? { ok: true, providerId: entry.id } : { ok: false, error: "Resend returned no id." }));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Posts to Resend, trying once more when it is busy or briefly unreachable. */
async function post(
  url: string,
  body: unknown,
  idempotencyKey: string,
): Promise<{ ok: true; body: unknown } | { ok: false; error: string }> {
  let lastError = "Could not reach Resend.";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await wait(1200);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const parsed = (await response.json().catch(() => null)) as { message?: string; name?: string } | null;
      if (response.ok) return { ok: true, body: parsed };
      lastError = String(parsed?.message ?? parsed?.name ?? `HTTP ${response.status}`).slice(0, 500);
      // Too many requests, or Resend having trouble: worth one more try.
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      lastError = aborted ? "Timed out reaching Resend." : "Could not reach Resend.";
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: lastError };
}
