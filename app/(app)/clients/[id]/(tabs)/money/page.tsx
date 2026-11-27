import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { SubTabs } from "@/components/clients/sub-tabs";
import { DocumentList } from "@/components/documents/document-list";
import { NewDocumentDialog } from "@/components/documents/new-document-dialog";
import { InvoiceList } from "@/components/invoices/invoice-list";
import { TabPage } from "@/components/shared/tab-page";
import { Button } from "@/components/ui/button";
import { canBill, clientContext } from "@/lib/clients/access";
import { formatMoney } from "@/lib/clients/money";
import { listDocuments } from "@/lib/supabase/queries/clients/documents";
import { listInvoices } from "@/lib/supabase/queries/clients/invoices";

export const metadata = { title: "Client · Money" };

/** Invoices and proposals for one client, behind one switch. */
export default async function ClientMoneyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  const [{ id }, { view }] = await Promise.all([params, searchParams]);
  const ctx = await clientContext();
  if (!ctx) notFound();
  const billing = canBill(ctx, id);
  const documentsOn = ctx.documents;
  if (!billing && !documentsOn) notFound();
  const showing = view === "proposals" || !billing ? "proposals" : "invoices";
  const base = `/clients/${id}/money`;

  const [invoices, documents] = await Promise.all([billing ? listInvoices(id) : Promise.resolve([]), documentsOn ? listDocuments(id) : Promise.resolve([])]);
  const open = invoices.filter((i) => i.status === "sent");
  const outstanding = open.reduce((sum, i) => sum + i.total, 0);

  const switcher =
    billing && documentsOn ? (
      <SubTabs
        label="Money views"
        items={[
          { key: "invoices", label: <>Invoices <span className="text-muted-foreground tabular-nums">{invoices.length}</span></>, href: base, active: showing === "invoices" },
          { key: "proposals", label: <>Proposals <span className="text-muted-foreground tabular-nums">{documents.length}</span></>, href: `${base}?view=proposals`, active: showing === "proposals" },
        ]}
      />
    ) : null;

  if (showing === "invoices") {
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
        description={switcher ?? (invoices.length === 0 ? "No invoices yet" : `${invoices.length} total · ${open.length} open`)}
        action={
          <span className="flex items-center gap-3">
            {open.length ? <span className="text-sm text-muted-foreground max-sm:hidden">{open.length} open · {formatMoney(outstanding, open[0].currency)}</span> : null}
            {action}
          </span>
        }
        phoneAction={false}
      >
        <InvoiceList invoices={invoices} showClient={false} emptyTitle="No invoices for this client." emptyDescription="Create one and it is numbered, totalled and ready to send as a PDF." phoneAction={action} />
      </TabPage>
    );
  }

  const action = <NewDocumentDialog clients={[]} clientId={id} />;
  return (
    <TabPage description={switcher ?? (documents.length === 0 ? "No proposals or agreements yet" : `${documents.length} ${documents.length === 1 ? "document" : "documents"}`)} action={action} phoneAction={false}>
      <DocumentList documents={documents} showClient={false} emptyTitle="No documents for this client." emptyDescription="Start a proposal or agreement; it can be drafted from the guide in one click." phoneAction={action} />
    </TabPage>
  );
}
