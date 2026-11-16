// Server errors, reported by email. Next.js calls onRequestError for every
// error thrown while rendering a page or running a server action or route.
//
// The full error is always in the Vercel logs. This keeps a line for
// Activity > System log (system_events), and sends one email to
// ERROR_ALERT_EMAIL so a crash on the live site is noticed the day it
// happens instead of when someone complains. The same error is emailed at
// most once a day (dedupeKey), and "normal" priority means it never pushes
// an invitation out of the day's allowance. Without ERROR_ALERT_EMAIL no email is
// sent; outside production nothing is recorded or sent.

type RequestInfo = { path?: string; method?: string };
type ErrorContext = { routePath?: string; routeType?: string };

export async function onRequestError(
  error: unknown,
  request: RequestInfo,
  context: ErrorContext,
): Promise<void> {
  try {
    if (process.env.NEXT_RUNTIME !== "nodejs") return;
    if (process.env.NODE_ENV !== "production") return;

    const err = error as { message?: string; digest?: string; stack?: string } | null;
    const message = (err?.message ?? String(error)).slice(0, 500);
    // Redirects and not-found are how Next.js navigates, not failures.
    if (/NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK/.test(`${message} ${err?.digest ?? ""}`)) return;

    const route = context.routePath ?? request.path ?? "unknown page";
    const method = request.method ?? "GET";

    // Keep it for Activity > System log. Same place and same message on the
    // same day is one row with a count.
    try {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const signature = `${route}|${message}`.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id").slice(0, 200);
      const { error: recordError } = await createAdminClient().rpc("record_system_error", {
        p_source: route,
        p_method: method,
        p_route_type: context.routeType ?? null,
        p_message: message,
        p_digest: err?.digest ?? null,
        p_signature: signature,
      });
      if (recordError) console.error("[system log] Could not record the error:", recordError.message);
    } catch (recordError) {
      console.error("[system log] Could not record the error:", recordError);
    }

    const to = process.env.ERROR_ALERT_EMAIL?.trim();
    if (!to) return;
    const { sendMail } = await import("@/lib/email/mailer");
    await sendMail(
      "error_alert",
      { email: to },
      {
        route,
        method,
        routeType: context.routeType,
        message,
        digest: err?.digest,
        // Same place and same message on the same day = one email.
        day: new Date().toISOString().slice(0, 10),
      },
    );
  } catch (alertError) {
    console.error("[error alert] Could not send the alert:", alertError);
  }
}
