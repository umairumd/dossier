"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { clientContext, gateClient } from "@/lib/clients/access";
import { formatMoney, invoiceTotals, isCurrency, nextInvoiceNumber, round2 } from "@/lib/clients/money";
import type { BankAccount, BillingSettings, InvoiceStatus } from "@/lib/clients/types";
import { readBilling } from "@/lib/supabase/queries/clients/invoices";
import { logActivity } from "@/lib/helpers/activity-log";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { sendMail } from "@/lib/email/mailer";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface InvoiceItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface InvoiceInput {
  clientId: string;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  period: string;
  discountAmount: number;
  taxRate: number;
  notes: string;
  bankAccountId: string | null;
  items: InvoiceItemInput[];
}

const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/** Someone who may make invoices for at least one client; each action then checks its client's gate. */
async function financeContext() {
  const ctx = await clientContext();
  if (!ctx || !ctx.billsAny) return null;
  return ctx;
}

function cleanItems(items: InvoiceItemInput[]) {
  return (Array.isArray(items) ? items : [])
    .map((item, index) => ({
      position: index,
      description: typeof item.description === "string" ? item.description.trim().slice(0, 400) : "",
      quantity: round2(Math.max(0, num(item.quantity, 1))),
      unit_price: round2(num(item.unitPrice)),
    }))
    .filter((item) => item.description)
    .map((item) => ({ ...item, amount: round2(item.quantity * item.unit_price) }))
    .slice(0, 60);
}

function cleanInput(input: InvoiceInput) {
  const items = cleanItems(input.items);
  if (items.length === 0) return { error: "Add at least one line." } as const;
  if (!isCurrency(input.currency)) return { error: "Pick a currency." } as const;
  if (!isDate(input.issueDate)) return { error: "The issue date is missing." } as const;
  if (input.dueDate !== null && !isDate(input.dueDate)) return { error: "The due date isn't valid." } as const;
  const discount = round2(Math.max(0, num(input.discountAmount)));
  const taxRate = round2(Math.min(100, Math.max(0, num(input.taxRate))));
  const totals = invoiceTotals(items.map((i) => ({ quantity: i.quantity, unitPrice: i.unit_price })), discount, taxRate);
  return {
    items,
    row: {
      currency: input.currency,
      issue_date: input.issueDate,
      due_date: input.dueDate,
      period: typeof input.period === "string" && input.period.trim() ? input.period.trim().slice(0, 60) : null,
      discount_amount: totals.discountAmount,
      tax_rate: taxRate,
      subtotal: totals.subtotal,
      tax_amount: totals.taxAmount,
      total: totals.total,
      notes: typeof input.notes === "string" && input.notes.trim() ? input.notes.trim().slice(0, 4000) : null,
      bank_account_id: typeof input.bankAccountId === "string" && input.bankAccountId ? input.bankAccountId : null,
    },
  } as const;
}

export async function createInvoice(input: InvoiceInput): Promise<Result<{ id: string }>> {
  const ctx = await financeContext();
  if (!ctx) return { ok: false, error: "Only people with finance access can create invoices." };
  const gate = await gateClient(ctx, input.clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  if (!gate.invoices) return { ok: false, error: "You don't have invoices for this client." };
  const cleaned = cleanInput(input);
  if ("error" in cleaned) return { ok: false, error: cleaned.error as string };

  const { data: settings } = await ctx.admin.from("organization_settings").select("billing").eq("organization_id", ctx.orgId).maybeSingle();
  const prefix = readBilling(settings?.billing).invoicePrefix;
  const year = Number(cleaned.row.issue_date.slice(0, 4));
  const { data: last } = await ctx.admin
    .from("invoices")
    .select("number")
    .eq("organization_id", ctx.orgId)
    .like("number", `${prefix}-${year}-%`)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();

  let id: string | null = null;
  let number = "";
  let lastNumber = last?.number ?? null;
  for (let attempt = 0; attempt < 3 && !id; attempt++) {
    number = nextInvoiceNumber(prefix, year, lastNumber);
    const { data, error } = await ctx.admin
      .from("invoices")
      .insert({ organization_id: ctx.orgId, client_id: input.clientId, number, created_by: ctx.me.id, ...cleaned.row })
      .select("id")
      .single();
    if (data) id = data.id;
    else if (error?.code === "23505") lastNumber = number;
    else return { ok: false, error: "Couldn't create the invoice." };
  }
  if (!id) return { ok: false, error: "Couldn't find a free invoice number." };
  await ctx.admin.from("invoice_items").insert(cleaned.items.map((item) => ({ invoice_id: id, ...item })));
  void logActivity({ orgId: ctx.orgId, eventType: "invoice_created", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: input.clientId, entityName: gate.name, metadata: { invoiceId: id, number, total: formatMoney(cleaned.row.total, cleaned.row.currency) } });
  revalidate(input.clientId, id);
  return { ok: true, id };
}

export async function updateInvoice(invoiceId: string, input: InvoiceInput): Promise<Result> {
  const ctx = await financeContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const { data: existing } = await ctx.admin.from("invoices").select("client_id, status").eq("id", invoiceId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!existing) return { ok: false, error: "Invoice not found." };
  if (existing.status !== "draft") return { ok: false, error: "Only drafts can be edited. Void it and create a new one instead." };
  const gate = await gateClient(ctx, existing.client_id);
  if (!gate || !gate.invoices) return { ok: false, error: "Not allowed." };
  const cleaned = cleanInput({ ...input, clientId: existing.client_id });
  if ("error" in cleaned) return { ok: false, error: cleaned.error as string };
  const { error } = await ctx.admin.from("invoices").update({ ...cleaned.row, updated_at: new Date().toISOString() }).eq("id", invoiceId);
  if (error) return { ok: false, error: "Couldn't save the invoice." };
  await ctx.admin.from("invoice_items").delete().eq("invoice_id", invoiceId);
  await ctx.admin.from("invoice_items").insert(cleaned.items.map((item) => ({ invoice_id: invoiceId, ...item })));
  revalidate(existing.client_id, invoiceId);
  return { ok: true };
}

/** Status moves. Paid and void are reversible back to sent / draft (undo toasts). */
export async function setInvoiceStatus(invoiceId: string, status: InvoiceStatus): Promise<Result> {
  const ctx = await financeContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const { data: invoice } = await ctx.admin.from("invoices").select("client_id, status, number, total, currency").eq("id", invoiceId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!invoice) return { ok: false, error: "Invoice not found." };
  const gate = await gateClient(ctx, invoice.client_id);
  if (!gate || !gate.invoices) return { ok: false, error: "Not allowed." };
  const allowed: Record<InvoiceStatus, InvoiceStatus[]> = {
    draft: ["sent", "void"],
    sent: ["paid", "void", "draft"],
    paid: ["sent"],
    void: ["draft"],
  };
  if (!allowed[invoice.status as InvoiceStatus].includes(status)) return { ok: false, error: `Can't move a ${invoice.status} invoice to ${status}.` };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status, updated_at: now };
  if (status === "paid") patch.paid_at = now;
  if (status === "sent") patch.paid_at = null;
  if (status === "sent" && invoice.status === "draft") patch.sent_at = now;
  if (status === "draft") { patch.sent_at = null; patch.paid_at = null; }
  const { error } = await ctx.admin.from("invoices").update(patch).eq("id", invoiceId);
  if (error) return { ok: false, error: "Couldn't update the invoice." };
  if (status === "paid" || (status === "sent" && invoice.status === "draft")) {
    void logActivity({ orgId: ctx.orgId, eventType: status === "paid" ? "invoice_paid" : "invoice_sent", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: invoice.client_id, entityName: gate.name, metadata: { invoiceId, number: invoice.number, total: formatMoney(Number(invoice.total), invoice.currency) } });
  }
  revalidate(invoice.client_id, invoiceId);
  return { ok: true };
}

/** Emails the client a link to the PDF and marks the invoice sent. */
export async function sendInvoice(invoiceId: string, input: { email: string; message: string }): Promise<Result> {
  const ctx = await financeContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const { data: invoice } = await ctx.admin
    .from("invoices")
    .select("client_id, status, number, total, currency, due_date, public_token, send_count, clients(name, contact_name)")
    .eq("id", invoiceId)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (!invoice) return { ok: false, error: "Invoice not found." };
  if (invoice.status === "void" || invoice.status === "paid") return { ok: false, error: `This invoice is ${invoice.status}.` };
  const gate = await gateClient(ctx, invoice.client_id);
  if (!gate || !gate.invoices) return { ok: false, error: "Not allowed." };
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter the email to send it to." };
  const client = invoice.clients as unknown as { name: string; contact_name: string | null } | null;
  const now = new Date().toISOString();
  const attempt = (Number(invoice.send_count) || 0) + 1;
  await ctx.admin
    .from("invoices")
    .update({ status: "sent", sent_at: invoice.status === "draft" ? now : undefined, send_count: attempt, updated_at: now })
    .eq("id", invoiceId);
  const dueOn = invoice.due_date ? new Date(`${invoice.due_date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 2000) : "";
  after(() =>
    sendMail(
      "invoice",
      { email, name: client?.contact_name ?? client?.name ?? null },
      { number: invoice.number, total: formatMoney(Number(invoice.total), invoice.currency), dueOn, link: `${getSiteUrl()}/i/${invoice.public_token}`, message: message || null, invoiceId, attempt },
      { organizationId: ctx.orgId },
    ),
  );
  if (invoice.status === "draft") {
    void logActivity({ orgId: ctx.orgId, eventType: "invoice_sent", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: invoice.client_id, entityName: gate.name, metadata: { invoiceId, number: invoice.number, total: formatMoney(Number(invoice.total), invoice.currency), to: email } });
  }
  revalidate(invoice.client_id, invoiceId);
  return { ok: true };
}

export async function deleteDraftInvoice(invoiceId: string): Promise<Result> {
  const ctx = await financeContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const { data: invoice } = await ctx.admin.from("invoices").select("client_id, status").eq("id", invoiceId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!invoice) return { ok: false, error: "Invoice not found." };
  const gate = await gateClient(ctx, invoice.client_id);
  if (!gate || !gate.invoices) return { ok: false, error: "Not allowed." };
  if (invoice.status !== "draft") return { ok: false, error: "Only drafts can be deleted; void it instead." };
  await ctx.admin.from("invoices").delete().eq("id", invoiceId);
  revalidate(invoice.client_id, invoiceId);
  return { ok: true };
}

export async function saveBillingSettings(input: BillingSettings): Promise<Result> {
  // The organization's business details and bank accounts: owners, admins and Finance.
  const ctx = await financeContext();
  if (!ctx || !ctx.finance) return { ok: false, error: "Not allowed." };
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const accounts: BankAccount[] = (Array.isArray(input.accounts) ? input.accounts : [])
    .map((a) => ({
      id: text(a.id, 40) || crypto.randomUUID(),
      label: text(a.label, 80),
      currency: isCurrency(a.currency) ? a.currency : "PKR",
      holder: text(a.holder, 120),
      bank: text(a.bank, 120),
      details: text(a.details, 1000),
    }))
    .filter((a) => a.label)
    .slice(0, 20);
  const billing = {
    businessName: text(input.businessName, 120),
    address: text(input.address, 400),
    taxId: text(input.taxId, 80),
    email: text(input.email, 120),
    phone: text(input.phone, 40),
    website: text(input.website, 120),
    terms: text(input.terms, 2000),
    invoicePrefix: (text(input.invoicePrefix, 8).toUpperCase().replace(/[^A-Z0-9]/g, "") || "INV"),
    accounts,
  };
  const { error } = await ctx.admin.from("organization_settings").update({ billing }).eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't save the billing settings." };
  revalidatePath("/organization/settings");
  revalidatePath("/invoices", "layout");
  return { ok: true };
}

function revalidate(clientId: string, invoiceId: string) {
  revalidatePath("/invoices", "layout");
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath(`/clients/${clientId}`, "layout");
  revalidatePath("/clients");
}
