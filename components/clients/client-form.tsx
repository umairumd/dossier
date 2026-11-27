"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";
import { TagInput } from "@/components/shared/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CURRENCIES } from "@/lib/clients/money";
import { CLIENT_STATUSES, type ClientStatus } from "@/lib/clients/types";
import type { ClientInput } from "@/lib/actions/clients/clients";

export type ClientFormValues = Required<Omit<ClientInput, "startedOn" | "services">> & { startedOn: string; services: string };

export const EMPTY_CLIENT: ClientFormValues = {
  name: "",
  status: "prospect",
  contactName: "",
  email: "",
  phone: "",
  website: "",
  location: "",
  currency: "PKR",
  services: "",
  summary: "",
  startedOn: "",
};

export function toClientInput(values: ClientFormValues): ClientInput {
  return {
    ...values,
    services: splitServices(values.services),
    startedOn: values.startedOn || null,
  };
}

function splitServices(text: string): string[] {
  return text.split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * The fields of a client, shared by the New and Edit dialogs. The five that
 * matter come first; the rest sit behind "More details" so a new client is
 * a short form (everything is editable later from the client's page).
 */
export function ClientFields({ values, onChange, idPrefix, expanded = false }: { values: ClientFormValues; onChange: (next: ClientFormValues) => void; idPrefix: string; expanded?: boolean }) {
  const set = <K extends keyof ClientFormValues>(key: K, value: ClientFormValues[K]) => onChange({ ...values, [key]: value });
  const id = (key: string) => `${idPrefix}-${key}`;
  const hasMore = Boolean(values.phone || values.website || values.location || values.startedOn || values.summary);
  const [more, setMore] = useState(expanded || hasMore);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={id("name")} required className="sm:col-span-2">
          <Input id={id("name")} value={values.name} onChange={(e) => set("name", e.target.value)} placeholder="Acme Studios" autoFocus />
        </Field>
        <Field label="Status" htmlFor={id("status")}>
          <Select value={values.status} onValueChange={(v) => set("status", v as ClientStatus)}>
            <SelectTrigger id={id("status")}><SelectValue /></SelectTrigger>
            <SelectContent>
              {CLIENT_STATUSES.map((s) => (
                <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Invoice currency" htmlFor={id("currency")}>
          <Select value={values.currency} onValueChange={(v) => set("currency", v)}>
            <SelectTrigger id={id("currency")}><SelectValue /></SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Contact person" htmlFor={id("contact")}>
          <Input id={id("contact")} value={values.contactName} onChange={(e) => set("contactName", e.target.value)} />
        </Field>
        <Field label="Email" htmlFor={id("email")} hint="Invoices and documents are sent here.">
          <Input id={id("email")} type="email" value={values.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Services" htmlFor={id("services")} hint="Press Enter or a comma after each one." className="sm:col-span-2">
          <TagInput
            id={id("services")}
            value={splitServices(values.services)}
            onChange={(list) => set("services", list.join(", "))}
            placeholder="Social media, Web design, SEO"
          />
        </Field>
      </div>
      {more ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" htmlFor={id("phone")}>
            <Input id={id("phone")} value={values.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Website" htmlFor={id("website")}>
            <Input id={id("website")} value={values.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />
          </Field>
          <Field label="Location" htmlFor={id("location")}>
            <Input id={id("location")} value={values.location} onChange={(e) => set("location", e.target.value)} placeholder="City, country" />
          </Field>
          <Field label="Client since" htmlFor={id("started")}>
            <Input id={id("started")} type="date" value={values.startedOn} onChange={(e) => set("startedOn", e.target.value)} />
          </Field>
          <Field label="One-line summary" htmlFor={id("summary")} className="sm:col-span-2">
            <Textarea id={id("summary")} rows={2} value={values.summary} onChange={(e) => set("summary", e.target.value)} placeholder="Who they are and what we do for them." />
          </Field>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setMore(true)}>
          <Plus data-icon="inline-start" />
          Add phone, website, location, start date and summary
        </Button>
      )}
    </div>
  );
}
