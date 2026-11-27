import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { InvoiceList, INVOICE_COLUMNS } from "@/components/invoices/invoice-list";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataListSkeleton } from "@/components/shared/skeletons";
import { TabPage, TabPageSkeleton } from "@/components/shared/tab-page";
import { formatMoney } from "@/lib/clients/money";
import type { Invoice, InvoiceStatus } from "@/lib/clients/types";
import { listInvoices } from "@/lib/supabase/queries/clients/invoices";

const EMPTY: Record<InvoiceStatus, [string, string]> = {
  sent: ["Nothing outstanding.", "Invoices you send show here until they're paid."],
  draft: ["No drafts.", "Start one with New invoice; it stays here until you send it."],
  paid: ["Nothing paid yet.", "Invoices marked paid move here."],
  void: ["Nothing voided.", "Voided invoices keep their number and stay here for the record."],
};

function sumByCurrency(invoices: Invoice[]): string {
  const totals = new Map<string, number>();
  for (const i of invoices) totals.set(i.currency, (totals.get(i.currency) ?? 0) + i.total);
  return [...totals.entries()].map(([c, t]) => formatMoney(t, c)).join(" · ");
}

export function InvoicesTab({ status }: { status: InvoiceStatus }) {
  return (
    <Suspense fallback={<InvoicesTabSkeleton />}>
      <InvoicesTabBody status={status} />
    </Suspense>
  );
}

async function InvoicesTabBody({ status }: { status: InvoiceStatus }) {
  const all = await listInvoices();
  const invoices = all.filter((i) => i.status === status);
  const overdue = invoices.filter((i) => i.overdue).length;
  const action = (
    <Button asChild>
      <Link href="/invoices/new">
        <Plus data-icon="inline-start" />
        New invoice
      </Link>
    </Button>
  );
  const description =
    invoices.length === 0
      ? `No ${status === "sent" ? "open" : status} invoices`
      : `${invoices.length} ${status === "sent" ? "open" : status} · ${sumByCurrency(invoices)}${overdue ? ` · ${overdue} overdue` : ""}`;
  return (
    <TabPage description={description} action={action} phoneAction={false}>
      <InvoiceList invoices={invoices} emptyTitle={EMPTY[status][0]} emptyDescription={EMPTY[status][1]} phoneAction={action} />
    </TabPage>
  );
}

export function InvoicesTabSkeleton() {
  return (
    <TabPageSkeleton label="invoices" action="button" actionClassName="w-[126px]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-full rounded-lg" />
        <DataListSkeleton columns={INVOICE_COLUMNS} header={["Invoice", "Client", "Issued", "Due", "Total", ""]} rows={5} cells={["text", "text", "text", "text", "chevron"]} />
      </div>
    </TabPageSkeleton>
  );
}
