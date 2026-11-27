import { cache } from "react";
import { billableClientIds, canBill, clientContext, gateClient, managedClientIds, type ClientContext } from "@/lib/clients/access";
import type { BillingSettings, Invoice, InvoiceItem, InvoiceStatus } from "@/lib/clients/types";

const INVOICE_COLUMNS =
  "id, client_id, number, currency, status, issue_date, due_date, period, subtotal, discount_amount, tax_rate, tax_amount, total, notes, bank_account_id, public_token, sent_at, paid_at, created_at, updated_at, client:clients!invoices_client_id_fkey(name), creator:profiles!invoices_created_by_fkey(full_name)";

type Row = {
  id: string;
  client_id: string;
  number: string;
  currency: string;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string | null;
  period: string | null;
  subtotal: number | string;
  discount_amount: number | string;
  tax_rate: number | string;
  tax_amount: number | string;
  total: number | string;
  notes: string | null;
  bank_account_id: string | null;
  public_token: string;
  sent_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
  client: { name: string } | { name: string }[] | null;
  creator: { full_name: string } | { full_name: string }[] | null;
};

const one = <T,>(value: T | T[] | null): T | null => (Array.isArray(value) ? (value[0] ?? null) : value);
const num = (value: number | string | null | undefined) => Number(value ?? 0);

function toInvoice(row: Row, items: InvoiceItem[], today: string): Invoice {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: one(row.client)?.name ?? "",
    number: row.number,
    currency: row.currency,
    status: row.status,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    period: row.period ?? null,
    subtotal: num(row.subtotal),
    discountAmount: num(row.discount_amount),
    taxRate: num(row.tax_rate),
    taxAmount: num(row.tax_amount),
    total: num(row.total),
    notes: row.notes,
    bankAccountId: row.bank_account_id,
    publicToken: row.public_token,
    sentAt: row.sent_at,
    paidAt: row.paid_at,
    createdByName: one(row.creator)?.full_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items,
    overdue: row.status === "sent" && Boolean(row.due_date) && (row.due_date as string) < today,
  };
}

async function itemsFor(ctx: ClientContext, invoiceIds: string[]): Promise<Map<string, InvoiceItem[]>> {
  const out = new Map<string, InvoiceItem[]>();
  if (invoiceIds.length === 0) return out;
  // In batches: hundreds of ids in one filter make the request URL too long.
  const batches: string[][] = [];
  for (let i = 0; i < invoiceIds.length; i += 100) batches.push(invoiceIds.slice(i, i + 100));
  const results = await Promise.all(
    batches.map((ids) =>
      ctx.admin.from("invoice_items").select("id, invoice_id, position, description, quantity, unit_price, amount").in("invoice_id", ids).order("position"),
    ),
  );
  const data = results.flatMap((r) => r.data ?? []);
  for (const row of data) {
    const list = out.get(row.invoice_id) ?? [];
    list.push({ id: row.id, position: row.position, description: row.description, quantity: num(row.quantity), unitPrice: num(row.unit_price), amount: num(row.amount) });
    out.set(row.invoice_id, list);
  }
  return out;
}

/**
 * Every invoice this person may see, newest first; optionally one client's.
 * Finance sees the invoices of every client they can see; anyone else, the
 * clients whose crew they are on with the invoices switch.
 */
export const listInvoices = cache(async (clientId?: string): Promise<Invoice[]> => {
  const ctx = await clientContext();
  if (!ctx || !ctx.billsAny) return [];
  if (clientId && (!canBill(ctx, clientId) || !(await gateClient(ctx, clientId)))) return [];
  let query = ctx.admin.from("invoices").select(INVOICE_COLUMNS).eq("organization_id", ctx.orgId).order("issue_date", { ascending: false }).order("number", { ascending: false }).limit(500);
  if (clientId) query = query.eq("client_id", clientId);
  else if (!ctx.finance) {
    const ids = billableClientIds(ctx);
    if (ids.length === 0) return [];
    query = query.in("client_id", ids);
  } else if (ctx.access === "assigned") {
    const ids = await managedClientIds(ctx);
    if (ids.length === 0) return [];
    query = query.in("client_id", ids);
  }
  const { data, error } = await query;
  if (error) throw new Error("Failed to load invoices.");
  const rows = (data ?? []) as unknown as Row[];
  const today = new Date().toISOString().slice(0, 10);
  // Lines too: the list shows them and search matches them.
  const items = await itemsFor(ctx, rows.map((row) => row.id));
  return rows.map((row) => toInvoice(row, items.get(row.id) ?? [], today));
});

export const getInvoice = cache(async (invoiceId: string): Promise<Invoice | null> => {
  const ctx = await clientContext();
  if (!ctx || !ctx.billsAny || !/^[0-9a-f-]{36}$/i.test(invoiceId)) return null;
  const { data } = await ctx.admin.from("invoices").select(INVOICE_COLUMNS).eq("id", invoiceId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!data) return null;
  const row = data as unknown as Row;
  if (!canBill(ctx, row.client_id) || !(await gateClient(ctx, row.client_id))) return null;
  const items = await itemsFor(ctx, [row.id]);
  return toInvoice(row, items.get(row.id) ?? [], new Date().toISOString().slice(0, 10));
});

export function readBilling(raw: unknown): BillingSettings {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : "");
  const accounts = Array.isArray(input.accounts)
    ? (input.accounts as Record<string, unknown>[])
        .filter((a) => a && typeof a.id === "string")
        .map((a) => ({
          id: String(a.id),
          label: typeof a.label === "string" ? a.label : "",
          currency: typeof a.currency === "string" ? a.currency : "PKR",
          holder: typeof a.holder === "string" ? a.holder : "",
          bank: typeof a.bank === "string" ? a.bank : "",
          details: typeof a.details === "string" ? a.details : "",
        }))
    : [];
  return {
    businessName: text("businessName"),
    address: text("address"),
    taxId: text("taxId"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    terms: text("terms"),
    invoicePrefix: text("invoicePrefix") || "INV",
    numberStyle: input.numberStyle === "date" ? "date" : "year",
    defaultDueDays: input.defaultDueDays === null ? null : typeof input.defaultDueDays === "number" && Number.isFinite(input.defaultDueDays) ? Math.min(365, Math.max(0, Math.round(input.defaultDueDays))) : 14,
    showBankDetails: input.showBankDetails !== false,
    accounts,
  };
}

/** Business profile and bank accounts; anyone who may make an invoice. */
export const getBillingSettings = cache(async (): Promise<BillingSettings | null> => {
  const ctx = await clientContext();
  if (!ctx || !ctx.billsAny) return null;
  const { data } = await ctx.admin.from("organization_settings").select("billing").eq("organization_id", ctx.orgId).maybeSingle();
  return readBilling(data?.billing);
});
