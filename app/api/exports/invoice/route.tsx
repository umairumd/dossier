import { NextResponse } from "next/server";
import { clientContext } from "@/lib/clients/access";
import { renderInvoicePdf } from "@/lib/exports/clients/render";
import { getInvoice } from "@/lib/supabase/queries/clients/invoices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/exports/invoice?id= — anyone who may bill the invoice's client (getInvoice checks).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const [ctx, invoice] = await Promise.all([clientContext(), getInvoice(id)]);
  if (!ctx || !ctx.billsAny) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  return renderInvoicePdf(invoice, ctx.orgId, params.get("inline") === "1");
}
