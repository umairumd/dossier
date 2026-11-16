// Server errors, reported by email. Next.js calls onRequestError for every
// error thrown while rendering a page or running a server action or route.
//
// The full error is always in the Vercel logs. This adds one email to
// ERROR_ALERT_EMAIL so a crash on the live site is noticed the day it
// happens instead of when someone complains. The same error is emailed at
// most once a day (dedupeKey), and "normal" priority means it never pushes
// an invitation out of the day's allowance. Without ERROR_ALERT_EMAIL, or
// outside production, nothing is sent.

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
    const to = process.env.ERROR_ALERT_EMAIL?.trim();
    if (!to) return;

    const err = error as { message?: string; digest?: string; stack?: string } | null;
    const message = (err?.message ?? String(error)).slice(0, 500);
    // Redirects and not-found are how Next.js navigates, not failures.
    if (/NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK/.test(`${message} ${err?.digest ?? ""}`)) return;

    const route = context.routePath ?? request.path ?? "unknown page";
    const day = new Date().toISOString().slice(0, 10);
    // Same place and same message on the same day = one email.
    const signature = `${route}|${message}`.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id").slice(0, 140);

    const { sendEmail } = await import("@/lib/email/send");
    await sendEmail({
      to,
      type: "error_alert",
      priority: "normal",
      dedupeKey: `error_alert:${day}:${signature}`,
      subject: `Dossier error on ${route}`,
      content: {
        preview: message,
        heading: "Something failed on the live site",
        paragraphs: [
          `Where: ${request.method ?? "GET"} ${route}${context.routeType ? ` (${context.routeType})` : ""}`,
          `What: ${message}`,
          err?.digest ? `Reference: ${err.digest}. Search the Vercel logs for this to see the full error.` : "The full error is in the Vercel logs.",
        ],
        note: "You get this once a day per error, however many times it happens.",
      },
    });
  } catch (alertError) {
    console.error("[error alert] Could not send the alert:", alertError);
  }
}
