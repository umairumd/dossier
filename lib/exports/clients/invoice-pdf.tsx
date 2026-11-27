// The invoice PDF: Dossier's invoice turned into the data of the invoice
// template (Inoma's design, ./invoice-template.tsx).
import type { BankAccount, BillingSettings, Invoice } from "@/lib/clients/types";
import { INVOICE_ASSET_DIR, InvoiceTemplate, type InvoiceTemplateData } from "./invoice-template";

export interface InvoiceClientDetails {
  name: string;
  contactName: string | null;
  location: string | null;
  phone: string | null;
}

/** BILL TO: the person, the company in bold, then where or how to reach them (three lines). */
export function billToLines(client: InvoiceClientDetails): InvoiceTemplateData["billTo"] {
  const contact = client.contactName?.trim();
  const lines: InvoiceTemplateData["billTo"] = [];
  if (contact) lines.push({ text: contact });
  if (client.name.trim() && client.name.trim().toLowerCase() !== contact?.toLowerCase()) lines.push({ text: client.name.trim(), bold: true });
  for (const extra of [client.location, client.phone]) {
    if (extra?.trim()) lines.push({ text: extra.trim() });
  }
  return lines.slice(0, 3);
}

export function InvoiceDocument({
  invoice, billing, account, orgName, logo, client,
}: {
  invoice: Invoice; billing: BillingSettings; account: BankAccount | null; orgName: string; logo: string | null; client: InvoiceClientDetails;
}) {
  const data: InvoiceTemplateData = {
    assetDir: INVOICE_ASSET_DIR,
    from: {
      name: billing.businessName || orgName,
      logo,
      email: billing.email,
      phone: billing.phone,
      website: billing.website,
      address: billing.address.split("\n").map((l) => l.trim()).filter(Boolean).join(", "),
    },
    billTo: billToLines(client),
    number: invoice.number,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    period: invoice.period,
    currency: invoice.currency,
    items: invoice.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPrice: i.unitPrice, amount: i.amount })),
    subtotal: invoice.subtotal,
    discount: invoice.discountAmount,
    taxRate: invoice.taxRate,
    taxAmount: invoice.taxAmount,
    total: invoice.total,
    status: invoice.status,
    payTo: account ? [account.holder || account.label, account.bank, ...account.details.split("\n")].map((l) => l.trim()).filter(Boolean) : [],
    notes: invoice.notes,
    showPattern: true,
  };
  return <InvoiceTemplate data={data} />;
}
