"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, SaveBar, SettingsSection } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveBillingSettings } from "@/lib/actions/clients/invoices";
import { CURRENCIES } from "@/lib/clients/money";
import type { BankAccount, BillingSettings } from "@/lib/clients/types";

/** What goes on every invoice: the business, the numbering and the bank accounts (one per currency). */
export function OrgBillingForm({ initial }: { initial: BillingSettings }) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = <K extends keyof BillingSettings>(key: K, value: BillingSettings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const today = new Date().toISOString().slice(0, 10);
  const example = form.numberStyle === "date"
    ? `${form.invoicePrefix || "ID"}${today.slice(2, 4)}-${today.slice(5, 7)}${today.slice(8, 10)}-01`
    : `${form.invoicePrefix || "INV"}-${today.slice(0, 4)}-001`;
  const setAccount = (id: string, patch: Partial<BankAccount>) => set("accounts", form.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  return (
    <SettingsSection
      title="Billing"
      description="Printed on every invoice. Bank accounts are listed per currency; the invoice picks one of the matching ones."
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await saveBillingSettings(form);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          setSaved(form);
          toast.success("Billing settings saved.");
        });
      }}
      footer={<SaveBar dirty={dirty} pending={pending} onReset={() => setForm(saved)} />}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" htmlFor="billing-name">
          <Input id="billing-name" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />
        </Field>
        <Field label="Invoice numbers" htmlFor="billing-number-style" hint={`Next one looks like ${example}.`}>
          <div className="flex gap-2">
            <Input id="billing-prefix" aria-label="Prefix" className="w-24" value={form.invoicePrefix} onChange={(e) => set("invoicePrefix", e.target.value.toUpperCase())} maxLength={8} />
            <Select value={form.numberStyle} onValueChange={(v) => set("numberStyle", v as BillingSettings["numberStyle"])}>
              <SelectTrigger id="billing-number-style" className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="year">By year · {(form.invoicePrefix || "INV")}-2026-001</SelectItem>
                <SelectItem value="date">By date · {(form.invoicePrefix || "ID")}26-1124-01</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Field>
        <Field label="Email" htmlFor="billing-email">
          <Input id="billing-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Phone" htmlFor="billing-phone">
          <Input id="billing-phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Website" htmlFor="billing-website">
          <Input id="billing-website" value={form.website} placeholder="www.example.com" onChange={(e) => set("website", e.target.value)} />
        </Field>
        <Field label="Tax / registration number" htmlFor="billing-tax">
          <Input id="billing-tax" value={form.taxId} onChange={(e) => set("taxId", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Address" htmlFor="billing-address" hint="The invoice prints it on one line, e.g. Sheridan, Wyoming, USA.">
            <Textarea id="billing-address" rows={2} value={form.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
        </div>
        <Field label="Due" htmlFor="billing-due" hint="For new invoices. On receipt prints “Payment due upon receipt”.">
          <Select value={form.defaultDueDays === null ? "receipt" : String(form.defaultDueDays)} onValueChange={(v) => set("defaultDueDays", v === "receipt" ? null : Number(v))}>
            <SelectTrigger id="billing-due" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="receipt">On receipt</SelectItem>
              <SelectItem value="7">7 days after issue</SelectItem>
              <SelectItem value="14">14 days after issue</SelectItem>
              <SelectItem value="30">30 days after issue</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Default notes" htmlFor="billing-terms" hint="Pre-filled in the notes of a new invoice, printed under the totals. Leave empty for none.">
            <Textarea id="billing-terms" rows={2} value={form.terms} onChange={(e) => set("terms", e.target.value)} placeholder="Payment within 14 days of the invoice date." />
          </Field>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <p className="text-[13px] font-medium">Bank accounts</p>
            <p className="text-xs text-muted-foreground">
              {form.showBankDetails ? "Each invoice picks one of the accounts in its currency, or none." : "Not printed on any invoice. Kept here for when you need them."}
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-[13px]">
            <Switch checked={form.showBankDetails} onCheckedChange={(v) => set("showBankDetails", v === true)} aria-label="Show bank details on invoices" />
            Show on invoices
          </label>
        </div>
        {form.accounts.length === 0 ? <p className="text-[13px] text-muted-foreground">None yet. Add one per currency you invoice in.</p> : null}
        {form.accounts.map((account) => (
          <div key={account.id} className="flex flex-col gap-3 rounded-lg p-3 ring-1 ring-inset ring-edge">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_2rem]">
              <Input value={account.label} placeholder="Label (Meezan PKR, Wise USD…)" aria-label="Account label" onChange={(e) => setAccount(account.id, { label: e.target.value })} />
              <Select value={account.currency} onValueChange={(v) => setAccount(account.id, { currency: v })}>
                <SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label="Remove account" onClick={() => set("accounts", form.accounts.filter((a) => a.id !== account.id))}>
                <Trash2 />
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input value={account.holder} placeholder="Account holder" aria-label="Account holder" onChange={(e) => setAccount(account.id, { holder: e.target.value })} />
              <Input value={account.bank} placeholder="Bank" aria-label="Bank" onChange={(e) => setAccount(account.id, { bank: e.target.value })} />
            </div>
            <Textarea rows={2} value={account.details} placeholder="Account number, IBAN, SWIFT, routing: exactly as it should print." aria-label="Account details" onChange={(e) => setAccount(account.id, { details: e.target.value })} />
          </div>
        ))}
        <Button type="button" variant="outline" className="self-start" disabled={form.accounts.length >= 20} onClick={() => set("accounts", [...form.accounts, { id: crypto.randomUUID(), label: "", currency: "PKR", holder: "", bank: "", details: "" }])}>
          <Plus data-icon="inline-start" />
          Add account
        </Button>
      </div>
    </SettingsSection>
  );
}
