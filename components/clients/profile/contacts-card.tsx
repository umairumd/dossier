"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail, MessageCircle, MoreHorizontal, Phone, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { Field, FieldRow } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { removeClientContact, saveClientContact, type ContactInput } from "@/lib/actions/clients/knowledge";
import { CONTACT_APPROVALS, type ClientContact } from "@/lib/clients/model";

type Draft = ContactInput & { id: string | null; openedAt: string | null };

const CHANNEL_LABEL: Record<string, string> = { email: "Email", whatsapp: "WhatsApp", phone: "Phone call", other: "Other" };

const empty = (): Draft => ({ id: null, openedAt: null, name: "", role: "", email: "", phone: "", preferredChannel: "", approves: [], notes: "", isPrimary: false });

function whatsappLink(phone: string): string {
  return `https://wa.me/${phone.replace(/[^\d]/g, "")}`;
}

/** The client's people: who they are, how to reach them, what they sign off. */
export function ContactsCard({ clientId, contacts }: { clientId: string; contacts: ClientContact[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      if (!draft) return;
      const { id, openedAt, ...input } = draft;
      const result = await saveClientContact(clientId, id, input, openedAt);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(id ? "Contact saved." : "Contact added.");
      setDraft(null);
      router.refresh();
    });

  const remove = (contact: ClientContact) =>
    startTransition(async () => {
      const result = await removeClientContact(clientId, contact.id);
      if (!result.ok) toast.error(result.error);
      else toast.success(`${contact.name} removed.`);
      router.refresh();
    });

  const makePrimary = (contact: ClientContact) =>
    startTransition(async () => {
      const result = await saveClientContact(
        clientId,
        contact.id,
        { name: contact.name, role: contact.role ?? "", email: contact.email ?? "", phone: contact.phone ?? "", preferredChannel: contact.preferredChannel ?? "", approves: contact.approves, notes: contact.notes ?? "", isPrimary: true },
        contact.updatedAt,
      );
      if (!result.ok) toast.error(result.error);
      else toast.success(`${contact.name} is now the main contact.`);
      router.refresh();
    });

  return (
    <Card>
      <CardTitleHeader
        title="Contacts"
        aside={
          <Button size="sm" variant="outline" onClick={() => setDraft(empty())}>
            <Plus data-icon="inline-start" />
            Add contact
          </Button>
        }
      />
      <CardContent>
        {contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No contacts yet. Add the people we talk to, how they like to be reached, and what they approve.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {contacts.map((c) => (
              <li key={c.id} className="flex min-w-0 flex-col gap-2 rounded-xl bg-fill-subtle p-3 ring-1 ring-inset ring-edge">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {c.name}
                      {c.isPrimary ? <Star className="size-3.5 shrink-0 fill-current text-warn" aria-label="Main contact" /> : null}
                    </p>
                    {c.role ? <p className="truncate text-xs text-muted-foreground">{c.role}</p> : null}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`} title="More" className="-mt-1 -mr-1 shrink-0 text-muted-foreground" disabled={pending}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() =>
                          setDraft({ id: c.id, openedAt: c.updatedAt, name: c.name, role: c.role ?? "", email: c.email ?? "", phone: c.phone ?? "", preferredChannel: c.preferredChannel ?? "", approves: c.approves, notes: c.notes ?? "", isPrimary: c.isPrimary })
                        }
                      >
                        Edit
                      </DropdownMenuItem>
                      {!c.isPrimary ? <DropdownMenuItem onSelect={() => makePrimary(c)}>Make main contact</DropdownMenuItem> : null}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => remove(c)}>Remove</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="flex flex-col gap-1 text-[13px]">
                  {c.email ? (
                    <a href={`mailto:${c.email}`} className="flex min-w-0 items-center gap-1.5 text-muted-foreground hover:text-foreground">
                      <Mail className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{c.email}</span>
                    </a>
                  ) : null}
                  {c.phone ? (
                    <span className="flex items-center gap-3">
                      <a href={`tel:${c.phone.replace(/\s+/g, "")}`} className="flex min-w-0 items-center gap-1.5 text-muted-foreground hover:text-foreground">
                        <Phone className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{c.phone}</span>
                      </a>
                      {c.preferredChannel === "whatsapp" ? (
                        <a href={whatsappLink(c.phone)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                          <MessageCircle className="size-3.5" aria-hidden />
                          WhatsApp
                        </a>
                      ) : null}
                    </span>
                  ) : null}
                </div>
                {c.preferredChannel || c.approves.length ? (
                  <div className="flex flex-wrap gap-1">
                    {c.preferredChannel ? <span className="rounded-md bg-card px-1.5 text-[11px] leading-5 text-muted-foreground ring-1 ring-inset ring-edge">Prefers {CHANNEL_LABEL[c.preferredChannel]}</span> : null}
                    {c.approves.map((a) => (
                      <span key={a} className="rounded-md bg-info/12 px-1.5 text-[11px] leading-5 text-info ring-1 ring-inset ring-info/30">Approves {CONTACT_APPROVALS.find((x) => x.key === a)?.label.toLowerCase()}</span>
                    ))}
                  </div>
                ) : null}
                {c.notes ? <p className="text-xs whitespace-pre-wrap text-muted-foreground">{c.notes}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? null : setDraft(null))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit contact" : "Add a contact"}</DialogTitle>
            <DialogDescription>The main contact&apos;s details also appear on invoices.</DialogDescription>
          </DialogHeader>
          {draft ? (
            <DialogBody>
              <FieldRow>
                <Field label="Name" htmlFor="contact-name" required>
                  <Input id="contact-name" value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </Field>
                <Field label="Role" htmlFor="contact-role">
                  <Input id="contact-role" value={draft.role} maxLength={120} placeholder="Owner, Marketing lead…" onChange={(e) => setDraft({ ...draft, role: e.target.value })} />
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Email" htmlFor="contact-email">
                  <Input id="contact-email" type="email" value={draft.email} maxLength={200} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
                </Field>
                <Field label="Phone or WhatsApp" htmlFor="contact-phone">
                  <Input id="contact-phone" type="tel" value={draft.phone} maxLength={60} placeholder="+44 7700 900000" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
                </Field>
              </FieldRow>
              <Field label="Best way to reach them" htmlFor="contact-channel">
                <Select value={draft.preferredChannel || "none"} onValueChange={(v) => setDraft({ ...draft, preferredChannel: v === "none" ? "" : v })}>
                  <SelectTrigger id="contact-channel" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {Object.entries(CHANNEL_LABEL).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Approves">
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {CONTACT_APPROVALS.map((a) => (
                    <label key={a.key} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={draft.approves.includes(a.key)}
                        onCheckedChange={(v) => setDraft({ ...draft, approves: v === true ? [...draft.approves, a.key] : draft.approves.filter((x) => x !== a.key) })}
                      />
                      {a.label}
                    </label>
                  ))}
                </div>
              </Field>
              <Field label="Notes" htmlFor="contact-notes">
                <Textarea id="contact-notes" value={draft.notes} rows={2} maxLength={1000} placeholder="Replies fast on WhatsApp, quiet on Fridays…" onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
              </Field>
              <label className="flex items-center justify-between gap-3 text-sm">
                Main contact
                <Switch checked={draft.isPrimary} onCheckedChange={(v) => setDraft({ ...draft, isPrimary: v === true })} aria-label="Main contact" />
              </label>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={pending}>Cancel</Button>
            <Button onClick={save} disabled={pending || !draft?.name.trim()}>{pending ? "Saving…" : draft?.id ? "Save" : "Add contact"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
