// What a client opens from the email: one invoice or document by its public
// token, with no session. The token is 24 random bytes, so it is the key.
import { createAdminClient } from "@/lib/supabase/admin";
import { readBlocks } from "./documents";
import type { ClientDocument, Invoice, InvoiceItem } from "@/lib/clients/types";

const TOKEN = /^[0-9a-f]{48}$/;

export async function getInvoiceByToken(token: string): Promise<{ invoice: Invoice; orgId: string } | null> {
  if (!TOKEN.test(token)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("invoices")
    .select("id, organization_id, client_id, number, currency, status, issue_date, due_date, period, subtotal, discount_amount, tax_rate, tax_amount, total, notes, bank_account_id, public_token, sent_at, paid_at, created_at, updated_at, client:clients!invoices_client_id_fkey(name)")
    .eq("public_token", token)
    .maybeSingle();
  if (!data || data.status === "draft") return null;
  const { data: items } = await admin.from("invoice_items").select("id, position, description, quantity, unit_price, amount").eq("invoice_id", data.id).order("position");
  const client = Array.isArray(data.client) ? data.client[0] : data.client;
  const today = new Date().toISOString().slice(0, 10);
  const invoice: Invoice = {
    id: data.id,
    clientId: data.client_id,
    clientName: client?.name ?? "",
    number: data.number,
    currency: data.currency,
    status: data.status,
    issueDate: data.issue_date,
    dueDate: data.due_date,
    period: (data.period as string | null) ?? null,
    subtotal: Number(data.subtotal),
    discountAmount: Number(data.discount_amount),
    taxRate: Number(data.tax_rate),
    taxAmount: Number(data.tax_amount),
    total: Number(data.total),
    notes: data.notes,
    bankAccountId: data.bank_account_id,
    publicToken: data.public_token,
    sentAt: data.sent_at,
    paidAt: data.paid_at,
    createdByName: null,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    items: ((items ?? []) as { id: string; position: number; description: string; quantity: number | string; unit_price: number | string; amount: number | string }[]).map<InvoiceItem>((i) => ({
      id: i.id,
      position: i.position,
      description: i.description,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unit_price),
      amount: Number(i.amount),
    })),
    overdue: data.status === "sent" && Boolean(data.due_date) && data.due_date < today,
  };
  return { invoice, orgId: data.organization_id };
}

export async function getDocumentByToken(token: string): Promise<{ document: ClientDocument; orgId: string } | null> {
  if (!TOKEN.test(token)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("client_documents")
    .select("id, organization_id, client_id, kind, title, status, blocks, version, from_document_id, public_token, sent_at, accepted_at, created_by, created_at, updated_at, client:clients!client_documents_client_id_fkey(name)")
    .eq("public_token", token)
    .maybeSingle();
  if (!data || data.status === "draft" || data.status === "archived") return null;
  const client = Array.isArray(data.client) ? data.client[0] : data.client;
  const document: ClientDocument = {
    id: data.id,
    clientId: data.client_id,
    clientName: client?.name ?? "",
    kind: data.kind,
    title: data.title,
    status: data.status,
    blocks: readBlocks(data.blocks),
    version: data.version,
    fromDocumentId: data.from_document_id,
    publicToken: data.public_token,
    sentAt: data.sent_at,
    acceptedAt: data.accepted_at,
    createdBy: data.created_by,
    createdByName: null,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
  return { document, orgId: data.organization_id };
}
