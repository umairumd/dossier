import { NextResponse } from "next/server";
import { clientContext } from "@/lib/clients/access";
import { renderDocumentPdf } from "@/lib/exports/clients/render";
import { getDocument } from "@/lib/supabase/queries/clients/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/exports/document?id= — people with documents access, for a client they can see.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const [ctx, document] = await Promise.all([clientContext(), getDocument(id)]);
  if (!ctx || !ctx.documents) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  return renderDocumentPdf(document, ctx.orgId, false);
}
