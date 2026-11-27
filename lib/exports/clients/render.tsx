// Renders an invoice or a document to a PDF response. Used by the signed-in
// export routes (after their own access check) and by the public token
// routes (the token is the access check).
import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { createAdminClient } from "@/lib/supabase/admin";
import { readBilling } from "@/lib/supabase/queries/clients/invoices";
import type { ClientDocument, Invoice } from "@/lib/clients/types";
import { InvoiceDocument } from "./invoice-pdf";
import { ClientDocumentPdf } from "./document-pdf";

async function letterhead(orgId: string) {
  const admin = createAdminClient();
  const [{ data: settings }, { data: org }] = await Promise.all([
    admin.from("organization_settings").select("billing").eq("organization_id", orgId).maybeSingle(),
    admin.from("organizations").select("name").eq("id", orgId).maybeSingle(),
  ]);
  return { billing: readBilling(settings?.billing), orgName: (org?.name as string | undefined) ?? "" };
}

function pdfResponse(pdf: Buffer, fileName: string, inline: boolean) {
  const disposition = inline ? "inline" : "attachment";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${fileName.replace(/[^\x20-\x7e]/g, "")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

export async function renderInvoicePdf(invoice: Invoice, orgId: string, inline: boolean) {
  const { billing, orgName } = await letterhead(orgId);
  const account = billing.accounts.find((a) => a.id === invoice.bankAccountId) ?? null;
  const pdf = await renderToBuffer(<InvoiceDocument invoice={invoice} billing={billing} account={account} orgName={orgName} />);
  return pdfResponse(pdf, `${invoice.number}.pdf`, inline);
}

export async function renderDocumentPdf(document: ClientDocument, orgId: string, inline: boolean) {
  const { billing, orgName } = await letterhead(orgId);
  const pdf = await renderToBuffer(<ClientDocumentPdf document={document} billing={billing} orgName={orgName} />);
  const kind = document.kind === "proposal" ? "Proposal" : "Agreement";
  return pdfResponse(pdf, `${kind} - ${document.title}.pdf`, inline);
}
