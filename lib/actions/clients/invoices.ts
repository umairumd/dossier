"use server";

import { recordClientEvent } from "@/lib/clients/events";

import { logClientActivity } from "@/lib/clients/client-activity";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { clientContext, gateClient } from "@/lib/clients/access";
import { dateInvoiceBase, formatMoney, isCurrency, nextDateInvoiceNumber, nextInvoiceNumber } from "@/lib/clients/money";
import type { BankAccount, BillingSettings, InvoiceStatus } from "@/lib/clients/types";
import { readBilling } from "@/lib/supabase/queries/clients/invoices";
import { cleanInvoiceInput as cleanInput, type InvoiceInput } from "@/lib/clients/invoice-input";

export type { InvoiceInput, InvoiceItemInput } from "@/lib/clients/invoice-input";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { sendMail } from "@/lib/email/mailer";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Someone who may make invoices for at least one client; each action then checks its client's gate. */
async function financeContext() {
  const ctx = await clientContext();
  if (!ctx || !ctx.billsAny) return null;
  return ctx;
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
  const billing = readBilling(settings?.billing);
  const prefix = billing.invoicePrefix;
  const byDate = billing.numberStyle === "date";
  const year = Number(cleaned.row.issue_date.slice(0, 4));
  const { data: last } = await ctx.admin
    .from("invoices")
    .select("number")
    .eq("organization_id", ctx.orgId)
    .like("number", byDate ? `${dateInvoiceBase(prefix, cleaned.row.issue_date)}%` : `${prefix}-${year}-%`)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  // An organization that prints no bank details never attaches an account.
  const row = billing.showBankDetails ? cleaned.row : { ...cleaned.row, bank_account_id: null };

  let id: string | null = null;
  let number = "";
  let lastNumber = last?.number ?? null;
  for (let attempt = 0; attempt < 3 && !id; attempt++) {
    number = byDate ? nextDateInvoiceNumber(prefix, cleaned.row.issue_date, lastNumber) : nextInvoiceNumber(prefix, year, lastNumber);
    const { data, error } = await ctx.admin
      .from("invoices")
      .insert({ organization_id: ctx.orgId, client_id: input.clientId, number, created_by: ctx.me.id, ...row })
      .select("id")
      .single();
    if (data) id = data.id;
    else if (error?.code === "23505") lastNumber = number;
    else return { ok: false, error: "Couldn't create the invoice." };
  }
  if (!id) return { ok: false, error: "Couldn't find a free invoice number." };
  await ctx.admin.from("invoice_items").insert(cleaned.items.map((item) => ({ invoice_id: id, ...item })));
  await logClientActivity({ orgId: ctx.orgId, eventType: "invoice_created", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: input.clientId, entityName: gate.name, metadata: { invoiceId: id, number, total: formatMoney(cleaned.row.total, cleaned.row.currency) } });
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
    await logClientActivity({ orgId: ctx.orgId, eventType: status === "paid" ? "invoice_paid" : "invoice_sent", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: invoice.client_id, entityName: gate.name, metadata: { invoiceId, number: invoice.number, total: formatMoney(Number(invoice.total), invoice.currency) } });
  }
  if (status === "void") {
    await recordClientEvent({ orgId: ctx.orgId, clientId: invoice.client_id, type: "invoice.void", actor: { id: ctx.me.id, name: ctx.me.full_name }, entity: { type: "invoice", id: invoiceId }, data: { number: invoice.number, total: formatMoney(Number(invoice.total), invoice.currency) } });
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
    await logClientActivity({ orgId: ctx.orgId, eventType: "invoice_sent", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: invoice.client_id, entityName: gate.name, metadata: { invoiceId, number: invoice.number, total: formatMoney(Number(invoice.total), invoice.currency), to: email } });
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
    numberStyle: input.numberStyle === "date" ? "date" : "year",
    defaultDueDays: input.defaultDueDays === null ? null : Math.min(365, Math.max(0, Math.round(Number(input.defaultDueDays) || 0))),
    showBankDetails: input.showBankDetails !== false,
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
