import { notFound } from "next/navigation";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { InvoiceStatusBadge } from "@/components/invoices/invoice-badge";
import { InvoiceEditor } from "@/components/invoices/invoice-editor";
import { InvoiceView } from "@/components/invoices/invoice-view";
import { PageHeader } from "@/components/shared/page-header";
import { clientContext } from "@/lib/clients/access";
import { formatDate } from "@/lib/helpers/dates";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { getClient, listClients } from "@/lib/supabase/queries/clients/clients";
import { getBillingSettings, getInvoice } from "@/lib/supabase/queries/clients/invoices";

export const metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ctx, invoice, billing] = await Promise.all([clientContext(), getInvoice(id), getBillingSettings()]);
  if (!ctx || !invoice || !billing) notFound();
  const client = await getClient(invoice.clientId);
  const account = billing.showBankDetails ? (billing.accounts.find((a) => a.id === invoice.bankAccountId) ?? null) : null;
  const clients = invoice.status === "draft" ? (await listClients()).map((c) => ({ id: c.id, name: c.name, currency: c.currency })) : [];

  const publicUrl = `${getSiteUrl()}/i/${invoice.publicToken}`;
  const title = (
    <>
      {invoice.number}
      <InvoiceStatusBadge invoice={invoice} />
    </>
  );
  const description = `${invoice.clientName} · ${invoice.status === "draft" ? "not sent yet" : `issued ${formatDate(invoice.issueDate)}`}`;

  return (
    <div className="flex flex-col gap-6">
      <BreadcrumbLabel label={invoice.number} />
      {invoice.status === "draft" ? (
        <InvoiceEditor invoice={invoice} clients={clients} billing={billing} title={title} description={description} clientEmail={client?.email ?? null} publicUrl={publicUrl} />
      ) : (
        <>
          <PageHeader title={title} description={description} action={<InvoiceActions invoice={invoice} clientEmail={client?.email ?? null} publicUrl={publicUrl} />} />
          <InvoiceView invoice={invoice} account={account} />
        </>
      )}
    </div>
  );
}
