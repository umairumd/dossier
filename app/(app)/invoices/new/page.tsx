import { notFound } from "next/navigation";
import { InvoiceEditor } from "@/components/invoices/invoice-editor";
import { PageHeader } from "@/components/shared/page-header";
import { listClients } from "@/lib/supabase/queries/clients/clients";
import { getBillingSettings } from "@/lib/supabase/queries/clients/invoices";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const [{ client }, clients, billing] = await Promise.all([searchParams, listClients(), getBillingSettings()]);
  if (!billing) notFound();
  const options = clients.filter((c) => c.status !== "archived").map((c) => ({ id: c.id, name: c.name, currency: c.currency }));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="New invoice" description="Saved as a draft until you send it." />
      <InvoiceEditor clients={options} billing={billing} initialClientId={client} />
    </div>
  );
}
