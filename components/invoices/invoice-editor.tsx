"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createInvoice, updateInvoice, type InvoiceInput } from "@/lib/actions/clients/invoices";
import { CURRENCIES, formatMoney, invoiceTotals } from "@/lib/clients/money";
import type { BillingSettings, Invoice } from "@/lib/clients/types";

export interface ClientOption {
  id: string;
  name: string;
  currency: string;
}

type Line = { key: string; description: string; quantity: string; unitPrice: string };

const newLine = (): Line => ({ key: Math.random().toString(36).slice(2), description: "", quantity: "1", unitPrice: "" });
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** "November 2026" for the month `offset` months from the date's month. */
function monthLabel(iso: string, offset = 0): string {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Drafts are edited here; new invoices start here too. Totals are worked out as you type. */
export function InvoiceEditor({ invoice, clients, billing, initialClientId }: { invoice?: Invoice; clients: ClientOption[]; billing: BillingSettings; initialClientId?: string }) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const firstClient = clients.find((c) => c.id === (invoice?.clientId ?? initialClientId)) ?? clients[0];
  const [clientId, setClientId] = useState(firstClient?.id ?? "");
  const [currency, setCurrency] = useState(invoice?.currency ?? firstClient?.currency ?? "PKR");
  const [issueDate, setIssueDate] = useState(invoice?.issueDate ?? today);
  const [dueDate, setDueDate] = useState(invoice?.dueDate ?? addDays(today, 14));
  // New invoices bill the month they are issued in (paid in advance); last month is one tap away.
  const [period, setPeriod] = useState(invoice ? (invoice.period ?? "") : monthLabel(today));
  const [lines, setLines] = useState<Line[]>(() =>
    invoice && invoice.items.length > 0
      ? invoice.items.map((i) => ({ key: i.id, description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice) }))
      : [newLine()],
  );
  const [discount, setDiscount] = useState(invoice ? String(invoice.discountAmount || "") : "");
  const [taxRate, setTaxRate] = useState(invoice ? String(invoice.taxRate || "") : "");
  const [notes, setNotes] = useState(invoice?.notes ?? billing.terms ?? "");
  const [bankAccountId, setBankAccountId] = useState(invoice?.bankAccountId ?? "");
  const [pending, startTransition] = useTransition();

  const accounts = billing.accounts.filter((a) => a.currency === currency);
  const totals = useMemo(
    () => invoiceTotals(lines.map((l) => ({ quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0 })), Number(discount) || 0, Number(taxRate) || 0),
    [lines, discount, taxRate],
  );

  const pickClient = (id: string) => {
    setClientId(id);
    const c = clients.find((x) => x.id === id);
    if (c && !invoice) setCurrency(c.currency);
  };

  const setLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const save = () => {
    if (!clientId) {
      toast.error("Pick a client.");
      return;
    }
    const input: InvoiceInput = {
      clientId,
      currency,
      issueDate,
      dueDate: dueDate || null,
      period,
      discountAmount: Number(discount) || 0,
      taxRate: Number(taxRate) || 0,
      notes,
      bankAccountId: accounts.some((a) => a.id === bankAccountId) ? bankAccountId : null,
      items: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0 })),
    };
    if (!input.items.some((i) => i.description.trim())) {
      toast.error("Add at least one line.");
      return;
    }
    startTransition(async () => {
      if (invoice) {
        const result = await updateInvoice(invoice.id, input);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success("Invoice saved.");
        router.refresh();
      } else {
        const result = await createInvoice(input);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success("Invoice created.");
        router.push(`/invoices/${result.id}`);
      }
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardTitleHeader title="Who and when" />
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Client" htmlFor="inv-client" required className="sm:col-span-2">
              <Select value={clientId} onValueChange={pickClient} disabled={Boolean(invoice)}>
                <SelectTrigger id="inv-client"><SelectValue placeholder="Pick a client" /></SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Currency" htmlFor="inv-currency">
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger id="inv-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Pay to" htmlFor="inv-account" hint={accounts.length === 0 ? `No ${currency} account in Organization → General → Billing.` : undefined}>
              <Select value={bankAccountId || "__none"} onValueChange={(v) => setBankAccountId(v === "__none" ? "" : v)}>
                <SelectTrigger id="inv-account"><SelectValue placeholder="Bank account" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Not on the invoice</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Issue date" htmlFor="inv-issued" required>
              <Input id="inv-issued" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
            </Field>
            <Field label="Due date" htmlFor="inv-due">
              <Input id="inv-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            <Field label="Billing period" htmlFor="inv-period" hint="Printed under the date. Empty prints the due date instead.">
              <Input id="inv-period" list="inv-period-options" value={period} maxLength={60} onChange={(e) => setPeriod(e.target.value)} placeholder={monthLabel(issueDate || today)} />
              <datalist id="inv-period-options">
                <option value={monthLabel(issueDate || today)} />
                <option value={monthLabel(issueDate || today, -1)} />
                <option value={monthLabel(issueDate || today, 1)} />
              </datalist>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Lines" />
          <CardContent className="flex flex-col gap-3">
            <div className="hidden grid-cols-[minmax(0,1fr)_5rem_8rem_7rem_2rem] gap-2 text-xs text-muted-foreground sm:grid">
              <span>Description</span>
              <span>Qty</span>
              <span>Unit price</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            {lines.map((line) => {
              const amount = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
              return (
                <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_2rem] gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_8rem_7rem_2rem]">
                  <Input value={line.description} placeholder="Social media management, November" aria-label="Description" onChange={(e) => setLine(line.key, { description: e.target.value })} className="max-sm:col-span-1" />
                  <Button variant="ghost" size="icon" className="text-muted-foreground sm:order-last" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((l) => l.key !== line.key))}>
                    <Trash2 />
                  </Button>
                  <div className="grid grid-cols-[5rem_minmax(0,1fr)_7rem] gap-2 max-sm:col-span-2 sm:contents">
                    <Input value={line.quantity} inputMode="decimal" aria-label="Quantity" onChange={(e) => setLine(line.key, { quantity: e.target.value })} />
                    <Input value={line.unitPrice} inputMode="decimal" placeholder="0.00" aria-label="Unit price" onChange={(e) => setLine(line.key, { unitPrice: e.target.value })} />
                    <span className="flex h-9 items-center justify-end text-sm tabular-nums">{formatMoney(amount, currency)}</span>
                  </div>
                </div>
              );
            })}
            <Button type="button" variant="outline" className="self-start" disabled={lines.length >= 60} onClick={() => setLines((ls) => [...ls, newLine()])}>
              <Plus data-icon="inline-start" />
              Add line
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Notes on the invoice" />
          <CardContent>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Payment terms, references, thanks." aria-label="Notes" />
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardTitleHeader title="Totals" />
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatMoney(totals.subtotal, currency)}</span></div>
            <Field label="Discount" htmlFor="inv-discount">
              <Input id="inv-discount" inputMode="decimal" value={discount} placeholder="0.00" onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="Tax %" htmlFor="inv-tax">
              <Input id="inv-tax" inputMode="decimal" value={taxRate} placeholder="0" onChange={(e) => setTaxRate(e.target.value)} />
            </Field>
            {totals.taxAmount > 0 ? <div className="flex items-center justify-between"><span className="text-muted-foreground">Tax</span><span className="tabular-nums">{formatMoney(totals.taxAmount, currency)}</span></div> : null}
            <div className="flex items-center justify-between border-t border-edge pt-3 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(totals.total, currency)}</span></div>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={save} disabled={pending}>{pending ? "Saving…" : invoice ? "Save draft" : "Create draft"}</Button>
          {invoice ? null : (
            <Button variant="outline" onClick={() => router.back()} disabled={pending}>Cancel</Button>
          )}
        </div>
        {!invoice ? <p className="text-xs text-muted-foreground">The number is given when the draft is created: {billing.invoicePrefix}-{issueDate.slice(0, 4)}-…</p> : null}
      </div>
    </div>
  );
}
