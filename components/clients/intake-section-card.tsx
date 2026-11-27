"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveClientSection } from "@/lib/actions/clients/clients";
import type { SectionDefinition, SectionField } from "@/lib/clients/sections";
import type { ClientSection } from "@/lib/clients/types";
import { formatDaysAgoShort } from "@/lib/helpers/dates";

type Values = Record<string, string>;

function toValues(definition: SectionDefinition, content: Record<string, unknown> | undefined): Values {
  const out: Values = {};
  for (const field of definition.fields) {
    const value = content?.[field.key];
    out[field.key] = Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : "";
  }
  return out;
}

function Display({ field, value }: { field: SectionField; value: unknown }) {
  if (field.kind === "list") {
    const items = Array.isArray(value) ? value.map(String).filter(Boolean) : [];
    if (items.length === 0) return <span className="text-muted-foreground">—</span>;
    return (
      <ul className="list-disc pl-4">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
  }
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return <span className="text-muted-foreground">—</span>;
  if (field.kind === "choice") return <>{field.options.find((o) => o.value === text)?.label ?? text}</>;
  if (field.kind === "url") {
    const href = /^https?:\/\//.test(text) ? text : `https://${text}`;
    return <a href={href} target="_blank" rel="noreferrer" className="break-all underline-offset-4 hover:underline">{text}</a>;
  }
  return <span className="whitespace-pre-wrap">{text}</span>;
}

/** One section of the intake: read view with an Edit that turns it into a form in place. */
export function IntakeSectionCard({ clientId, definition, section }: { clientId: string; definition: SectionDefinition; section: ClientSection | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Values>(() => toValues(definition, section?.content));
  const [pending, startTransition] = useTransition();

  const start = () => {
    setValues(toValues(definition, section?.content));
    setEditing(true);
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveClientSection(clientId, definition.key, values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${definition.title} saved.`);
      setEditing(false);
      router.refresh();
    });

  const filled = definition.fields.filter((f) => {
    const v = section?.content?.[f.key];
    return Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim();
  }).length;

  return (
    <Card id={definition.key} className="scroll-mt-24">
      <CardTitleHeader
        title={
          <span className="flex items-center gap-2">
            {definition.title}
            {definition.sensitive ? <Lock className="size-3.5 text-muted-foreground" aria-label="Owners, admins and account managers only" /> : null}
          </span>
        }
        aside={
          editing ? null : (
            <span className="flex items-center gap-2">
              <span>
                {filled === 0 ? "Empty" : `${filled} of ${definition.fields.length}`}
                {section?.updatedAt ? ` · ${section.updatedByName ?? "Someone"}, ${formatDaysAgoShort(section.updatedAt.slice(0, 10))?.toLowerCase()}` : ""}
              </span>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={start}>
                <Pencil className="mr-1 size-3" />
                {filled === 0 ? "Fill in" : "Edit"}
              </Button>
            </span>
          )
        }
      />
      <CardContent className="flex flex-col gap-4">
        <p className="text-[13px] text-muted-foreground">{definition.description}</p>
        {editing ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {definition.fields.map((field) => {
              const id = `${definition.key}-${field.key}`;
              const value = values[field.key] ?? "";
              const set = (next: string) => setValues((current) => ({ ...current, [field.key]: next }));
              return (
                <Field key={field.key} label={field.label} htmlFor={id} hint={field.kind === "list" ? (field.hint ?? "One per line") : undefined}>
                  {field.kind === "textarea" ? (
                    <Textarea id={id} rows={field.rows ?? 3} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
                  ) : field.kind === "list" ? (
                    <Textarea id={id} rows={3} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
                  ) : field.kind === "choice" ? (
                    <Select value={value || "__none"} onValueChange={(v) => set(v === "__none" ? "" : v)}>
                      <SelectTrigger id={id}><SelectValue placeholder="Pick one" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">Not set</SelectItem>
                        {field.options.map((o) => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input id={id} type={field.kind === "url" ? "url" : "text"} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
                  )}
                </Field>
              );
            })}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(false)} disabled={pending}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            {definition.fields.map((field) => (
              <div key={field.key} className="contents">
                <dt className="text-muted-foreground">{field.label}</dt>
                <dd className="min-w-0"><Display field={field} value={section?.content?.[field.key]} /></dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
