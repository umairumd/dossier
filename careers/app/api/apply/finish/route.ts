import { NextResponse } from "next/server";
import { callDossier } from "@/lib/dossier";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 60_000) return NextResponse.json({ ok: false, error: "Your answers are too long. Shorten them and try again." }, { status: 413 });
  let body: { draftId?: unknown; answers?: unknown; positionType?: unknown; website?: unknown; source?: unknown; campaign?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const { status, data } = await callDossier("POST", "/api/public/apply/finish", {
    draftId: body.draftId,
    answers: body.answers,
    positionType: body.positionType,
    website: body.website,
    source: body.source,
    campaign: body.campaign,
  });
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
