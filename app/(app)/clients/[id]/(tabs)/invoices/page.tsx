import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { InvoiceList } from "@/components/invoices/invoice-list";
import { TabPage } from "@/components/shared/tab-page";
import { Button } from "@/components/ui/button";
import { canBill, clientContext } from "@/lib/clients/access";
import { formatMoney } from "@/lib/clients/money";
import { listInvoices } from "@/lib/supabase/queries/clients/invoices";

export const metadata = { title: "Client · Invoices" };

export default async function ClientInvoicesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await clientContext();
  if (!ctx || !canBill(ctx, id)) notFound();
  const invoices = await listInvoices(id);
  const open = invoices.filter((i) => i.status === "sent");
  const outstanding = open.reduce((sum, i) => sum + i.total, 0);
  const action = (
    <Button asChild>
      <Link href={`/invoices/new?client=${id}`}>
        <Plus data-icon="inline-start" />
        New invoice
      </Link>
    </Button>
  );
  return (
    <TabPage
      description={invoices.length === 0 ? "No invoices yet" : `${invoices.length} total · ${open.length} open${open.length ? ` (${formatMoney(outstanding, open[0].currency)})` : ""}`}
      action={action}
      phoneAction={false}
    >
      <InvoiceList invoices={invoices} showClient={false} emptyTitle="No invoices for this client." emptyDescription="Create one and it is numbered, totalled and ready to send as a PDF." phoneAction={action} />
    </TabPage>
  );
}
