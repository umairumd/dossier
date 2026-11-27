// A small fixed-window limiter kept in memory. Each server instance counts
// on its own (Vercel runs several), so it is a brake on abuse, not an exact
// quota: enough to make guessing a token or hammering the vault pointless.
// For an exact, shared limit move the counts to Postgres or Upstash.

const windows = new Map<string, { count: number; resetAt: number }>();
let lastSweep = 0;

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, entry] of windows) if (entry.resetAt <= now) windows.delete(key);
}

/**
 * Counts one hit for `key` and says whether it is still within `limit` hits
 * per `windowMs`. `retryAfterSeconds` is set when it is not.
 */
export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  sweep(now);
  const entry = windows.get(key);
  if (!entry || entry.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) return { ok: false, remaining: 0, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
  return { ok: true, remaining: limit - entry.count, retryAfterSeconds: 0 };
}

/** The caller's address as the platform reports it; "unknown" when nothing says. */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return request.headers.get("x-real-ip")?.slice(0, 64) ?? "unknown";
}
