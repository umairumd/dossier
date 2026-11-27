"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Layers, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createInvoice, updateInvoice, type InvoiceInput } from "@/lib/actions/clients/invoices";
import { getServiceInvoiceLines } from "@/lib/actions/clients/work";
import { CURRENCIES, formatMoney, invoiceTotals } from "@/lib/clients/money";
import type { BillingSettings, Invoice } from "@/lib/clients/types";
import { InvoiceActions } from "./invoice-actions";
import { InvoicePreview } from "./invoice-preview";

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
export function InvoiceEditor({
  invoice, clients, billing, initialClientId, title, description, clientEmail = null, publicUrl = "",
}: {
  invoice?: Invoice; clients: ClientOption[]; billing: BillingSettings; initialClientId?: string;
  /** The page header is drawn here, so Save sits with Send in one group of actions. */
  title: React.ReactNode; description: React.ReactNode; clientEmail?: string | null; publicUrl?: string;
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const firstClient = clients.find((c) => c.id === (invoice?.clientId ?? initialClientId)) ?? clients[0];
  const [clientId, setClientId] = useState(firstClient?.id ?? "");
  const [currency, setCurrency] = useState(invoice?.currency ?? firstClient?.currency ?? "PKR");
  const [issueDate, setIssueDate] = useState(invoice?.issueDate ?? today);
  // New invoices: the organization's default (on receipt = no due date).
  const [dueDate, setDueDate] = useState(invoice ? (invoice.dueDate ?? "") : billing.defaultDueDays === null ? "" : addDays(today, billing.defaultDueDays));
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

  /** The client's active, priced services as lines (the empty first line is replaced). */
  const addFromServices = async () => {
    const result = await getServiceInvoiceLines(clientId);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const usable = result.lines.filter((l) => l.currency === currency);
    if (usable.length === 0) {
      toast.error(result.lines.length ? `None of the services is priced in ${currency}.` : "No active service has a price yet. Set prices on the client's Work tab.");
      return;
    }
    setLines((ls) => {
      const kept = ls.filter((l) => l.description.trim() || l.unitPrice.trim());
      const added = usable.map((l) => ({ ...newLine(), description: l.description, unitPrice: String(l.unitPrice) }));
      return [...kept, ...added].slice(0, 60);
    });
    toast.success(`${usable.length} line${usable.length === 1 ? "" : "s"} added from the services.`);
  };

  const setLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const input: InvoiceInput = useMemo(() => ({
      clientId,
      currency,
      issueDate,
      dueDate: dueDate || null,
      period,
      discountAmount: Number(discount) || 0,
      taxRate: Number(taxRate) || 0,
      notes,
      bankAccountId: billing.showBankDetails && accounts.some((a) => a.id === bankAccountId) ? bankAccountId : null,
      items: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0 })),
    }), [clientId, currency, issueDate, dueDate, period, discount, taxRate, notes, billing.showBankDetails, accounts, bankAccountId, lines]);

  // Unsaved changes: what is on screen against what was last saved.
  const snapshot = JSON.stringify(input);
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  const dirty = !invoice || snapshot !== savedSnapshot;

  const save = (): Promise<boolean> => {
    if (!clientId) {
      toast.error("Pick a client.");
      return Promise.resolve(false);
    }
    if (!input.items.some((i) => i.description.trim())) {
      toast.error("Add at least one line.");
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      startTransition(async () => {
        if (invoice) {
          const result = await updateInvoice(invoice.id, input);
          if (!result.ok) {
            toast.error(result.error);
            resolve(false);
            return;
          }
          setSavedSnapshot(snapshot);
          toast.success("Draft saved.");
          router.refresh();
          resolve(true);
        } else {
          const result = await createInvoice(input);
          if (!result.ok) {
            toast.error(result.error);
            resolve(false);
            return;
          }
          toast.success("Draft created.");
          router.push(`/invoices/${result.id}`);
          resolve(true);
        }
      });
    });
  };
  /** Before sending or marking sent: the PDF must be what is on screen. */
  const ensureSaved = async () => (invoice && !dirty ? true : save());

  // Cmd/Ctrl+S saves; leaving with unsaved changes asks first.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!invoice || !dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [invoice, dirty]);

  const saveButton = invoice ? (
    <Button variant="outline" onClick={() => void save()} disabled={pending || !dirty} title="Save (⌘S)">
      {dirty ? <Save data-icon="inline-start" /> : <Check data-icon="inline-start" />}
      {pending ? "Saving…" : dirty ? "Save draft" : "Saved"}
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
    <PageHeader
      title={title}
      description={description}
      action={
        invoice ? (
          <InvoiceActions invoice={invoice} clientEmail={clientEmail} publicUrl={publicUrl} saveButton={saveButton} beforeSend={ensureSaved} />
        ) : (
          <>
            <Button variant="ghost" onClick={() => router.back()} disabled={pending}>Cancel</Button>
            <Button onClick={() => void save()} disabled={pending}>{pending ? "Creating…" : "Create draft"}</Button>
          </>
        )
      }
    />
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardTitleHeader title="Who and when" />
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <Field label="Client" htmlFor="inv-client" required>
                <Select value={clientId} onValueChange={pickClient} disabled={Boolean(invoice)}>
                  <SelectTrigger id="inv-client" className="w-full"><SelectValue placeholder="Pick a client" /></SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Currency" htmlFor="inv-currency">
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger id="inv-currency" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
              <Field label="Issue date" htmlFor="inv-issued" required>
                <Input id="inv-issued" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </Field>
              <Field label="Due date" htmlFor="inv-due" hint="Leave empty for “Payment due upon receipt”.">
                <Input id="inv-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
            </div>
            <Field label="Billing period" htmlFor="inv-period" hint="Printed under the date, e.g. the month or the milestone.">
              <Input id="inv-period" list="inv-period-options" value={period} maxLength={60} onChange={(e) => setPeriod(e.target.value)} placeholder={monthLabel(issueDate || today)} />
              <datalist id="inv-period-options">
                <option value={monthLabel(issueDate || today)} />
                <option value={monthLabel(issueDate || today, -1)} />
                <option value={monthLabel(issueDate || today, 1)} />
              </datalist>
            </Field>
            {billing.showBankDetails ? (
            <Field label="Pay to" htmlFor="inv-account" hint={accounts.length === 0 ? `No ${currency} account in Organization → General → Billing.` : "Printed under the totals. Pick “Not on the invoice” to leave it off."}>
              <Select value={bankAccountId || "__none"} onValueChange={(v) => setBankAccountId(v === "__none" ? "" : v)}>
                <SelectTrigger id="inv-account" className="w-full"><SelectValue placeholder="Bank account" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Not on the invoice</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Lines" />
          <CardContent className="flex flex-col gap-3">
            <div className="hidden grid-cols-[minmax(0,1fr)_4rem_6.5rem_7.5rem_2rem] gap-2 text-xs text-muted-foreground sm:grid">
              <span>Description</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Unit price</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            {lines.map((line) => {
              const amount = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
              return (
                <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_2rem] gap-2 sm:grid-cols-[minmax(0,1fr)_4rem_6.5rem_7.5rem_2rem]">
                  <Input value={line.description} placeholder="Social media management, November" aria-label="Description" onChange={(e) => setLine(line.key, { description: e.target.value })} className="max-sm:col-span-1" />
                  <Button variant="ghost" size="icon" className="text-muted-foreground sm:order-last" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((l) => l.key !== line.key))}>
                    <Trash2 />
                  </Button>
                  <div className="grid grid-cols-[4rem_minmax(0,1fr)_7.5rem] gap-2 max-sm:col-span-2 sm:contents">
                    <Input value={line.quantity} inputMode="decimal" aria-label="Quantity" className="text-right tabular-nums" onChange={(e) => setLine(line.key, { quantity: e.target.value })} />
                    <Input value={line.unitPrice} inputMode="decimal" placeholder="0.00" aria-label="Unit price" className="text-right tabular-nums" onChange={(e) => setLine(line.key, { unitPrice: e.target.value })} />
                    <span className="flex h-9 items-center justify-end text-sm tabular-nums">{formatMoney(amount, currency)}</span>
                  </div>
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={lines.length >= 60} onClick={() => setLines((ls) => [...ls, newLine()])}>
                <Plus data-icon="inline-start" />
                Add line
              </Button>
              <Button type="button" variant="ghost" disabled={!clientId || lines.length >= 60 || pending} onClick={() => void addFromServices()}>
                <Layers data-icon="inline-start" />
                From services
              </Button>
            </div>
            <div className="mt-2 flex flex-col gap-2 border-t border-edge pt-4 text-sm sm:ml-auto sm:w-80">
              <div className="flex items-center justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatMoney(totals.subtotal, currency)}</span></div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="inv-discount" className="text-muted-foreground">Discount</label>
                <Input id="inv-discount" inputMode="decimal" value={discount} placeholder="0.00" onChange={(e) => setDiscount(e.target.value)} className="h-8 w-32 text-right tabular-nums" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="inv-tax" className="text-muted-foreground">Tax %</label>
                <Input id="inv-tax" inputMode="decimal" value={taxRate} placeholder="0" onChange={(e) => setTaxRate(e.target.value)} className="h-8 w-32 text-right tabular-nums" />
              </div>
              {totals.taxAmount > 0 ? <div className="flex items-center justify-between"><span className="text-muted-foreground">Tax</span><span className="tabular-nums">{formatMoney(totals.taxAmount, currency)}</span></div> : null}
              <div className="flex items-center justify-between border-t border-edge pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(totals.total, currency)}</span></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Notes on the invoice" />
          <CardContent>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Payment terms, references, thanks." aria-label="Notes" />
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4 xl:sticky xl:top-20 xl:self-start">
        {clientId && input.items.some((i) => i.description.trim()) ? (
          <InvoicePreview source={{ kind: "draft", invoiceId: invoice?.id, input }} />
        ) : (
          <div className="flex aspect-[595/842] w-full items-center justify-center rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground max-sm:aspect-auto max-sm:py-10">
            {clientId ? "Add a line to see the invoice." : "Pick a client to see the invoice."}
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
