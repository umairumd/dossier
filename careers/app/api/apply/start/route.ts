import { NextResponse } from "next/server";
import { callDossier } from "@/lib/dossier";

// Browser -> this site -> Dossier. Adds the applicant's address (for
// Dossier's limits) and the signature; passes the answer straight back.
export const dynamic = "force-dynamic";

function clientIp(request: Request): string {
  return (request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim().slice(0, 64);
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 16_000) return NextResponse.json({ ok: false, error: "Too large." }, { status: 413 });
  let body: { slug?: unknown; turnstileToken?: unknown; files?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const { status, data } = await callDossier("POST", "/api/public/apply/start", {
    slug: body.slug,
    turnstileToken: body.turnstileToken,
    files: body.files,
    ip: clientIp(request),
  });
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
