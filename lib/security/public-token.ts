import { NextResponse } from "next/server";
import { clientAddress, rateLimit } from "./rate-limit";

/**
 * The guard on /i/<token> and /d/<token>: a well-formed token (24 random
 * bytes as hex, so guessing is hopeless), few tries per address, and the
 * same 404 whether the token is malformed, unknown or for a draft, so a
 * caller learns nothing from the answer.
 */
export const PUBLIC_TOKEN = /^[0-9a-f]{48}$/;

export function guardPublicToken(request: Request, token: string): NextResponse | null {
  const address = clientAddress(request);
  const hits = rateLimit(`public-token:${address}`, 30, 10 * 60_000);
  if (!hits.ok) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429, headers: { "Retry-After": String(hits.retryAfterSeconds) } });
  }
  if (!PUBLIC_TOKEN.test(token)) return notFound();
  return null;
}

export function notFound() {
  return NextResponse.json({ error: "Not found." }, { status: 404, headers: { "X-Robots-Tag": "noindex" } });
}
