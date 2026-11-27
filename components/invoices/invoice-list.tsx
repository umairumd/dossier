"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Receipt } from "lucide-react";
import { DataList, DataListChevron, DataListRow } from "@/components/shared/data-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { formatMoney } from "@/lib/clients/money";
import type { Invoice } from "@/lib/clients/types";
import { formatDate } from "@/lib/helpers/dates";
import { InvoiceStatusBadge } from "./invoice-badge";

export const INVOICE_COLUMNS = "minmax(0,1.4fr) minmax(0,1fr) 7rem 7rem 8rem 2rem";

export function InvoiceList({ invoices, emptyTitle, emptyDescription, phoneAction, showClient = true }: { invoices: Invoice[]; emptyTitle: string; emptyDescription?: string; phoneAction?: ReactNode; showClient?: boolean }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((i) => [i.number, i.clientName, ...i.items.map((it) => it.description)].some((v) => v.toLowerCase().includes(q)));
  }, [invoices, query]);
  return (
    <div className="flex flex-col gap-4">
      <ListToolbar trailing={phoneAction} active={query ? 1 : 0}>
        <FilterSearchInput value={query} onChange={setQuery} placeholder="Search by number, client or line…" />
      </ListToolbar>
      {rows.length === 0 ? (
        <EmptyState icon={<Receipt className="size-5" />} title={query ? "No invoices match." : emptyTitle} description={query ? "Try another word." : emptyDescription} />
      ) : (
        <DataList columns={INVOICE_COLUMNS} header={["Invoice", showClient ? "Client" : "Lines", "Issued", "Due", "Total", ""]}>
          {rows.map((invoice) => (
            <DataListRow key={invoice.id} href={`/invoices/${invoice.id}`} label={`Open ${invoice.number}`}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{invoice.number}</span>
                  <span className="truncate text-[13px] text-muted-foreground md:hidden">{showClient ? invoice.clientName : formatDate(invoice.issueDate)}</span>
                </span>
                <InvoiceStatusBadge invoice={invoice} />
              </span>
              <span className="truncate text-[13px] text-muted-foreground max-md:hidden">{showClient ? invoice.clientName : invoice.items.map((i) => i.description).join(", ")}</span>
              <span className="text-[13px] text-muted-foreground max-md:hidden">{formatDate(invoice.issueDate)}</span>
              <span className="text-[13px] text-muted-foreground max-md:hidden">{invoice.dueDate ? formatDate(invoice.dueDate) : "—"}</span>
              <span className="text-right text-sm tabular-nums md:text-left">{formatMoney(invoice.total, invoice.currency)}</span>
              <DataListChevron />
            </DataListRow>
          ))}
        </DataList>
      )}
    </div>
  );
}
