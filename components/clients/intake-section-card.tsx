"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase, Building2, Code2, Globe, Lock, Megaphone, NotebookPen, Palette, Pencil, Plus, Swords, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveClientSection } from "@/lib/actions/clients/clients";
import type { SectionDefinition, SectionField } from "@/lib/clients/sections";
import type { ClientSection } from "@/lib/clients/types";
import { formatDaysAgoShort } from "@/lib/helpers/dates";
import { cn } from "@/lib/utils";

type Values = Record<string, string>;

const ICONS: Record<string, LucideIcon> = {
  business: Building2,
  engagement: Briefcase,
  audience: Users,
  competitors: Swords,
  visual: Palette,
  social: Globe,
  content: Megaphone,
  technical: Code2,
  pricing: Wallet,
  internal: NotebookPen,
};

function toValues(definition: SectionDefinition, content: Record<string, unknown> | undefined): Values {
  const out: Values = {};
  for (const field of definition.fields) {
    const value = content?.[field.key];
    out[field.key] = Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : "";
  }
  return out;
}

function hasValue(value: unknown): boolean {
  return Array.isArray(value) ? value.some((v) => String(v).trim()) : typeof value === "string" && value.trim() !== "";
}

function Display({ field, value }: { field: SectionField; value: unknown }) {
  if (field.kind === "list") {
    const items = Array.isArray(value) ? value.map(String).filter(Boolean) : [];
    return (
      <ul className="list-disc pl-4 marker:text-muted-foreground">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
  }
  const text = typeof value === "string" ? value.trim() : "";
  if (field.kind === "choice") return <>{field.options.find((o) => o.value === text)?.label ?? text}</>;
  if (field.kind === "url") {
    const href = /^https?:\/\//.test(text) ? text : `https://${text}`;
    return <a href={href} target="_blank" rel="noreferrer" className="break-all underline-offset-4 hover:underline">{text}</a>;
  }
  return <span className="whitespace-pre-wrap">{text}</span>;
}

/**
 * One section of the intake. Empty: what is missing and a button to start it.
 * Filled: only the answers. Setting up and editing happen in one modal; every
 * save keeps the previous version.
 */
export function IntakeSectionCard({ clientId, definition, section }: { clientId: string; definition: SectionDefinition; section: ClientSection | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>(() => toValues(definition, section?.content));
  const [pending, startTransition] = useTransition();
  // The version it was opened at: saving over someone else's newer save is refused.
  const [openedVersion, setOpenedVersion] = useState(section?.version ?? 0);
  const Icon = ICONS[definition.key] ?? NotebookPen;

  const filledFields = definition.fields.filter((f) => hasValue(section?.content?.[f.key]));
  const missing = definition.fields.length - filledFields.length;
  const empty = filledFields.length === 0;

  const start = () => {
    setOpenedVersion(section?.version ?? 0);
    setValues(toValues(definition, section?.content));
    setOpen(true);
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveClientSection(clientId, definition.key, values, openedVersion);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${definition.title} saved.`);
      setOpen(false);
      router.refresh();
    });

  const lock = definition.sensitive ? <Lock className="size-3.5 text-muted-foreground" aria-label="Owners, admins and crew members with Vault only" /> : null;

  return (
    <>
      {empty ? (
        <button
          type="button"
          id={definition.key}
          onClick={start}
          className="group relative flex min-h-44 scroll-mt-24 flex-col items-start overflow-hidden rounded-xl border border-dashed border-line-strong p-5 text-left outline-none transition-colors hover:border-ring/50 hover:bg-fill-subtle focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            {definition.title}
            {lock}
          </span>
          <span className="mt-auto flex flex-col gap-1 pt-6 pr-16">
            <span className="text-[15px] font-semibold tracking-tight">{definition.empty.title}</span>
            <span className="text-[13px] leading-relaxed text-muted-foreground">{definition.empty.text}</span>
            <span className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-foreground/90 group-hover:text-foreground">
              <Plus className="size-3.5" />
              {definition.empty.action}
            </span>
          </span>
          <Icon aria-hidden className="pointer-events-none absolute right-5 bottom-5 size-14 text-foreground/[0.07] transition-colors group-hover:text-foreground/10" strokeWidth={1.5} />
        </button>
      ) : (
        <Card id={definition.key} className="scroll-mt-24">
          <CardTitleHeader
            title={
              <span className="flex items-center gap-2">
                {definition.title}
                {lock}
              </span>
            }
            aside={
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={start}>
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
            }
          />
          <CardContent className="flex flex-1 flex-col gap-4">
            <dl className="flex flex-col gap-3 text-sm">
              {filledFields.map((field) => (
                <div key={field.key} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{field.label}</dt>
                  <dd className="min-w-0"><Display field={field} value={section?.content?.[field.key]} /></dd>
                </div>
              ))}
            </dl>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3 text-xs text-muted-foreground">
              <span>
                {section?.updatedAt ? `${section.updatedByName ?? "Someone"}, ${formatDaysAgoShort(section.updatedAt.slice(0, 10))?.toLowerCase()}` : ""}
              </span>
              {missing > 0 ? (
                <button type="button" onClick={start} className="font-medium text-foreground/80 hover:text-foreground">
                  {missing === 1 ? "1 more to fill" : `${missing} more to fill`}
                </button>
              ) : (
                <span>Complete</span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {definition.title}
              {lock}
            </DialogTitle>
            <DialogDescription>{definition.description}</DialogDescription>
          </DialogHeader>
          <form
            id={`intake-${definition.key}`}
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <DialogBody className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto">
              {definition.fields.map((field, index) => {
                const id = `${definition.key}-${field.key}`;
                const value = values[field.key] ?? "";
                const set = (next: string) => setValues((current) => ({ ...current, [field.key]: next }));
                return (
                  <Field key={field.key} label={field.label} htmlFor={id} hint={field.kind === "list" ? (field.hint ?? "One per line") : undefined}>
                    {field.kind === "textarea" ? (
                      <Textarea id={id} autoFocus={index === 0} rows={field.rows ?? 3} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
                    ) : field.kind === "list" ? (
                      <Textarea id={id} autoFocus={index === 0} rows={3} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
                    ) : field.kind === "choice" ? (
                      <Select value={value || "__none"} onValueChange={(v) => set(v === "__none" ? "" : v)}>
                        <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Pick one" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none">Not set</SelectItem>
                          {field.options.map((o) => (
                            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input id={id} autoFocus={index === 0} type={field.kind === "url" ? "url" : "text"} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
                    )}
                  </Field>
                );
              })}
            </DialogBody>
            <DialogFooter className={cn(section ? "sm:justify-between" : undefined)}>
              {section ? <p className="hidden self-center text-xs text-muted-foreground sm:block">Saving keeps the previous version.</p> : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
