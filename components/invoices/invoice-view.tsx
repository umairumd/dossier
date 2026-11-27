import Link from "next/link";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { formatMoney } from "@/lib/clients/money";
import type { BankAccount, Invoice } from "@/lib/clients/types";
import { formatDate } from "@/lib/helpers/dates";
import { InvoicePreview } from "./invoice-preview";

/** A sent, paid or void invoice as it was issued. */
export function InvoiceView({ invoice, account }: { invoice: Invoice; account: BankAccount | null }) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="flex flex-col gap-4">
      <Card>
        <CardTitleHeader title="Lines" />
        <CardContent className="flex flex-col">
          <div className="hidden grid-cols-[minmax(0,1fr)_5rem_8rem_8rem] gap-2 border-b border-edge pb-2 text-xs text-muted-foreground sm:grid">
            <span>Description</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit price</span>
            <span className="text-right">Amount</span>
          </div>
          <ul className="flex flex-col divide-y divide-line">
            {invoice.items.map((item) => (
              <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_5rem_8rem_8rem]">
                <span>{item.description}</span>
                <span className="text-right tabular-nums text-muted-foreground max-sm:hidden">{item.quantity}</span>
                <span className="text-right tabular-nums text-muted-foreground max-sm:hidden">{formatMoney(item.unitPrice, invoice.currency)}</span>
                <span className="text-right tabular-nums">{formatMoney(item.amount, invoice.currency)}</span>
              </li>
            ))}
          </ul>
          {invoice.notes ? <p className="mt-4 whitespace-pre-wrap text-sm text-muted-foreground">{invoice.notes}</p> : null}
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <Card>
          <CardTitleHeader title="Totals" />
          <CardContent className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatMoney(invoice.subtotal, invoice.currency)}</span></div>
            {invoice.discountAmount > 0 ? <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular-nums">−{formatMoney(invoice.discountAmount, invoice.currency)}</span></div> : null}
            {invoice.taxAmount > 0 ? <div className="flex justify-between"><span className="text-muted-foreground">Tax ({invoice.taxRate}%)</span><span className="tabular-nums">{formatMoney(invoice.taxAmount, invoice.currency)}</span></div> : null}
            <div className="flex justify-between border-t border-edge pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(invoice.total, invoice.currency)}</span></div>
          </CardContent>
        </Card>
        <Card>
          <CardTitleHeader title="Details" />
          <CardContent>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Client</dt>
              <dd><Link href={`/clients/${invoice.clientId}`} className="underline-offset-4 hover:underline">{invoice.clientName}</Link></dd>
              <dt className="text-muted-foreground">Issued</dt>
              <dd>{formatDate(invoice.issueDate)}</dd>
              <dt className="text-muted-foreground">Due</dt>
              <dd>{invoice.dueDate ? formatDate(invoice.dueDate) : "—"}</dd>
              {invoice.sentAt ? (<><dt className="text-muted-foreground">Sent</dt><dd>{formatDate(invoice.sentAt.slice(0, 10))}</dd></>) : null}
              {invoice.paidAt ? (<><dt className="text-muted-foreground">Paid</dt><dd>{formatDate(invoice.paidAt.slice(0, 10))}</dd></>) : null}
              <dt className="text-muted-foreground">Pay to</dt>
              <dd>{account ? `${account.label} (${account.bank})` : "Not on the invoice"}</dd>
              <dt className="text-muted-foreground">By</dt>
              <dd>{invoice.createdByName ?? "—"}</dd>
            </dl>
          </CardContent>
        </Card>
      </div>
      </div>
      <div className="xl:sticky xl:top-20 xl:self-start">
        <InvoicePreview source={{ kind: "saved", invoiceId: invoice.id }} />
      </div>
    </div>
  );
}
