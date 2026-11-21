import { NextResponse } from "next/server";
import { MAX_BODY_BYTES } from "./public-rules";
import { verifySignature, type PublicResult } from "./public-server";

// Shared by the public hiring endpoints: reads the body with a size cap,
// refuses anything the careers site did not sign, and answers in one shape.

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function signedBody(request: Request, path: string): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return { ok: false, response: reply({ ok: false, error: "Too large.", status: 413 }) };
  const text = request.method === "GET" ? "" : await request.text();
  if (text.length > MAX_BODY_BYTES) return { ok: false, response: reply({ ok: false, error: "Too large.", status: 413 }) };
  if (!verifySignature(request, path, text)) return { ok: false, response: reply({ ok: false, error: "Not allowed.", status: 401 }) };
  if (request.method === "GET") return { ok: true, body: null };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, response: reply({ ok: false, error: "Bad request.", status: 400 }) };
  }
}

export function reply<T>(result: PublicResult<T>): NextResponse {
  if (result.ok) return NextResponse.json(result, { headers: HEADERS });
  const { status = 400, ...rest } = result;
  return NextResponse.json(rest, { status, headers: HEADERS });
}
