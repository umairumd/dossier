import { NextResponse } from "next/server";
import { clientContext, gateClient } from "@/lib/clients/access";
import { cleanInvoiceInput, type InvoiceInput } from "@/lib/clients/invoice-input";
import { dateInvoiceBase, nextDateInvoiceNumber, nextInvoiceNumber } from "@/lib/clients/money";
import type { Invoice } from "@/lib/clients/types";
import { renderInvoicePdf } from "@/lib/exports/clients/render";
import { getInvoice, readBilling } from "@/lib/supabase/queries/clients/invoices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/exports/invoice/preview — the PDF of what is in the editor, unsaved.
// Body: { invoiceId?: string, input: InvoiceInput }. Same access as saving it.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { invoiceId?: unknown; input?: InvoiceInput } | null;
  const input = body?.input;
  if (!input || typeof input.clientId !== "string" || !UUID.test(input.clientId)) return NextResponse.json({ error: "Pick a client." }, { status: 400 });
  const invoiceId = typeof body?.invoiceId === "string" && UUID.test(body.invoiceId) ? body.invoiceId : null;

  const ctx = await clientContext();
  if (!ctx || !ctx.billsAny) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  const gate = await gateClient(ctx, input.clientId);
  if (!gate?.invoices) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  const saved = invoiceId ? await getInvoice(invoiceId) : null;
  if (invoiceId && !saved) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });

  const cleaned = cleanInvoiceInput(input);
  if ("error" in cleaned) return NextResponse.json({ error: cleaned.error }, { status: 400 });

  const { data: settings } = await ctx.admin.from("organization_settings").select("billing").eq("organization_id", ctx.orgId).maybeSingle();
  const billing = readBilling(settings?.billing);
  let number = saved?.number ?? "";
  if (!saved) {
    const byDate = billing.numberStyle === "date";
    const year = Number(cleaned.row.issue_date.slice(0, 4));
    const { data: last } = await ctx.admin
      .from("invoices")
      .select("number")
      .eq("organization_id", ctx.orgId)
      .like("number", byDate ? `${dateInvoiceBase(billing.invoicePrefix, cleaned.row.issue_date)}%` : `${billing.invoicePrefix}-${year}-%`)
      .order("number", { ascending: false })
      .limit(1)
      .maybeSingle();
    number = byDate ? nextDateInvoiceNumber(billing.invoicePrefix, cleaned.row.issue_date, last?.number ?? null) : nextInvoiceNumber(billing.invoicePrefix, year, last?.number ?? null);
  }

  const r = cleaned.row;
  const invoice: Invoice = {
    id: saved?.id ?? "preview",
    clientId: input.clientId,
    clientName: gate.name,
    number,
    currency: r.currency,
    status: saved?.status ?? "draft",
    issueDate: r.issue_date,
    dueDate: r.due_date,
    period: r.period,
    subtotal: r.subtotal,
    discountAmount: r.discount_amount,
    taxRate: r.tax_rate,
    taxAmount: r.tax_amount,
    total: r.total,
    notes: r.notes,
    bankAccountId: billing.showBankDetails ? r.bank_account_id : null,
    publicToken: "",
    sentAt: null,
    paidAt: null,
    createdByName: null,
    createdAt: "",
    updatedAt: "",
    items: cleaned.items.map((i) => ({ id: String(i.position), position: i.position, description: i.description.trim(), quantity: i.quantity, unitPrice: i.unit_price, amount: i.amount })),
    overdue: false,
  };
  return renderInvoicePdf(invoice, ctx.orgId, true);
}
