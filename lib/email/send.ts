import { createAdminClient } from "../supabase/admin";
import { renderEmailHtml, renderEmailText, type EmailContent } from "./layout";

// Sends one email through Resend and records it in email_log.
//
// Server only: it uses the service-role client and the Resend API key. It
// must not live in a "use server" file (everything exported from one can be
// called from the browser) and must never be imported by a client component.
//
// It never throws. An email is a side effect of something else (an invite, a
// leave decision), and that something else must not fail because mail did.
// Call it inside after() from next/server so it doesn't slow the action.
//
// Limits it keeps (Resend's free plan allows 100 emails a day):
//   - "normal" emails stop for the day once EMAIL_DAILY_CAP have gone out
//     in the last 24 hours (default 80), leaving room for the ones below.
//   - "essential" emails (invites, sign-in) are always attempted.
//   - With a dedupeKey, the same email is sent at most once, ever.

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

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const to = input.to.trim().toLowerCase();
  const subject = input.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 300);
  if (!EMAIL_PATTERN.test(to) || to.length > 320 || !subject) {
    return { ok: false, status: "invalid", error: "Invalid recipient or subject." };
  }
  const priority: EmailPriority = input.priority ?? "normal";

  try {
    const admin = createAdminClient();
    const configured = isEmailConfigured();

    let overCap = false;
    if (configured && priority === "normal") {
      const since = new Date(Date.now() - DAY_MS).toISOString();
      const { count, error: countError } = await admin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .in("status", ["sent", "sending"])
        .gte("created_at", since);
      // If the count can't be read, hold back rather than risk the quota.
      overCap = Boolean(countError) || (count ?? 0) >= dailyCap();
    }

    const initialStatus = !configured ? "skipped_config" : overCap ? "skipped_cap" : "sending";
    const { data: row, error: insertError } = await admin
      .from("email_log")
      .insert({
        organization_id: input.organizationId ?? null,
        profile_id: input.profileId ?? null,
        recipient: to,
        type: input.type,
        priority,
        subject,
        status: initialStatus,
        dedupe_key: input.dedupeKey ?? null,
        error: !configured ? "RESEND_API_KEY or EMAIL_FROM is not set." : null,
      })
      .select("id")
      .single();

    if (insertError || !row) {
      if (insertError?.code === UNIQUE_VIOLATION) {
        return { ok: true, status: "skipped_duplicate" };
      }
      // No log row means no cap and no record: don't send.
      console.error("[email] Could not write email_log:", insertError?.message);
      return { ok: false, status: "failed", error: "Could not record the email." };
    }

    if (initialStatus !== "sending") {
      if (initialStatus === "skipped_config") {
        console.warn(`[email] Not configured; skipped "${input.type}" to ${to}.`);
      }
      return { ok: false, status: initialStatus };
    }

    const outcome = await deliver(to, subject, input.content);
    await admin
      .from("email_log")
      .update({
        status: outcome.ok ? "sent" : "failed",
        provider_id: outcome.providerId ?? null,
        error: outcome.error ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    if (!outcome.ok) {
      console.error(`[email] "${input.type}" to ${to} failed:`, outcome.error);
      return { ok: false, status: "failed", error: outcome.error };
    }
    return { ok: true, status: "sent", providerId: outcome.providerId };
  } catch (error) {
    console.error("[email] Unexpected error:", error);
    return { ok: false, status: "failed", error: "Unexpected error." };
  }
}

async function deliver(
  to: string,
  subject: string,
  content: EmailContent,
): Promise<{ ok: boolean; providerId?: string; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM!.trim(),
        to: [to],
        subject,
        html: renderEmailHtml(content),
        text: renderEmailText(content),
        ...(process.env.EMAIL_REPLY_TO?.trim() ? { reply_to: process.env.EMAIL_REPLY_TO.trim() } : {}),
      }),
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as
      | { id?: string; message?: string; name?: string }
      | null;
    if (!response.ok || !body?.id) {
      const reason = body?.message ?? body?.name ?? `HTTP ${response.status}`;
      return { ok: false, error: String(reason).slice(0, 500) };
    }
    return { ok: true, providerId: body.id };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return { ok: false, error: aborted ? "Timed out reaching Resend." : "Could not reach Resend." };
  } finally {
    clearTimeout(timer);
  }
}
