"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, Receipt, Star, X } from "lucide-react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saveClientCrew } from "@/lib/actions/clients/clients";
import type { ClientManager, ClientRow, CrewMember } from "@/lib/clients/types";
import { DISCIPLINES, DISCIPLINE_LABEL, type Discipline } from "@/lib/clients/disciplines";

/** A first guess from the job title; changed in the dialog. */
function guessDiscipline(designation: string | null | undefined): Discipline | null {
  const t = (designation ?? "").toLowerCase();
  if (/design/.test(t)) return "design";
  if (/social|community/.test(t)) return "social";
  if (/develop|engineer/.test(t)) return "dev";
  if (/ads|media buy|performance/.test(t)) return "ads";
  if (/content|writer|copy/.test(t)) return "content";
  if (/manager|account|project/.test(t)) return "account";
  return null;
}
import { cn } from "@/lib/utils";

type Draft = Pick<CrewMember, "id" | "full_name" | "avatar" | "designation" | "leader" | "crewRole" | "vault" | "invoices" | "discipline">;

const toDraft = (crew: CrewMember[]): Draft[] => crew.map((m) => ({ ...m }));

/**
 * The crew of a client: who works on it, lead or member, and the two things
 * given per person (Vault, Invoices). Owners and admins have everything, so
 * their switches are on and locked. People who can't change the crew see it
 * read-only.
 */
export function CrewDialog({
  client, candidates, canManage, open, onOpenChange,
}: {
  client: ClientRow; candidates: ClientManager[]; canManage: boolean; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [crew, setCrew] = useState<Draft[]>(() => toDraft(client.crew));
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();
  const saved = JSON.stringify(toDraft(client.crew));
  const dirty = JSON.stringify(crew) !== saved;
  const available = candidates.filter((p) => !crew.some((m) => m.id === p.id));

  const handleOpenChange = (next: boolean) => {
    if (pending) return;
    if (next) setCrew(toDraft(client.crew));
    onOpenChange(next);
  };

  const patch = (id: string, change: Partial<Draft>) => setCrew((list) => list.map((m) => (m.id === id ? { ...m, ...change } : m)));

  const add = (person: ClientManager) => {
    setCrew((list) => [
      ...list,
      {
        id: person.id, full_name: person.full_name, avatar: person.avatar, designation: person.designation ?? null, leader: Boolean(person.leader),
        // The first person on an empty crew leads it.
        crewRole: list.length === 0 ? "lead" : "member",
        vault: Boolean(person.leader), invoices: Boolean(person.leader),
        discipline: guessDiscipline(person.designation),
      },
    ]);
    setAdding(false);
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveClientCrew(client.id, crew.map((m) => ({ profileId: m.id, role: m.crewRole, vault: m.vault, invoices: m.invoices, discipline: m.discipline })));
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Crew saved.");
      onOpenChange(false);
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Crew</DialogTitle>
          <DialogDescription>Who works on {client.name}. Being on the crew is enough to see the client.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
          {crew.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted-foreground">
              Nobody on this crew yet.{canManage ? " Add the people who work on this client." : ""}
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-edge">
              {crew.map((m) => {
                const lead = m.crewRole === "lead";
                return (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                    <MemberAvatar userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                        {m.full_name}
                        {lead ? <span className="rounded-full bg-warn/12 px-1.5 text-[11px] font-normal text-warn">Lead</span> : null}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{m.designation ?? (m.leader ? "Owner or admin" : "")}</span>
                    </span>
                    <span className="flex items-center gap-1 max-sm:w-full max-sm:pl-10">
                      <Select value={m.discipline ?? "none"} disabled={!canManage} onValueChange={(v) => patch(m.id, { discipline: v === "none" ? null : (v as Discipline) })}>
                        <SelectTrigger size="sm" className="w-32 border-transparent bg-transparent shadow-none hover:bg-fill-hover dark:bg-transparent" aria-label={`What ${m.full_name} does on this client`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No discipline</SelectItem>
                          {DISCIPLINES.map((d) => <SelectItem key={d} value={d}>{DISCIPLINE_LABEL[d]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <IconToggle label={lead ? "Lead (click to make a member)" : "Make lead"} pressed={lead} disabled={!canManage} onChange={(v) => patch(m.id, { crewRole: v ? "lead" : "member" })}>
                        <Star className={cn(lead && "fill-current text-warn")} />
                      </IconToggle>
                      {m.leader ? (
                        <span className="px-1.5 text-xs text-muted-foreground" title="Owners and admins see the Vault and invoices of every client">Full access</span>
                      ) : (
                        <>
                          <IconToggle label={m.vault ? "Can open the Vault" : "No Vault"} pressed={m.vault} disabled={!canManage} onChange={(v) => patch(m.id, { vault: v })}>
                            <KeyRound />
                          </IconToggle>
                          <IconToggle label={m.invoices ? "Can see invoices" : "No invoices"} pressed={m.invoices} disabled={!canManage} onChange={(v) => patch(m.id, { invoices: v })}>
                            <Receipt />
                          </IconToggle>
                        </>
                      )}
                      {canManage ? <RemoveButton name={m.full_name} onClick={() => setCrew((list) => list.filter((x) => x.id !== m.id))} /> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {canManage ? (
            <Popover open={adding} onOpenChange={setAdding}>
              <PopoverTrigger asChild>
                <button type="button" disabled={available.length === 0} className="flex h-10 items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 text-sm text-muted-foreground hover:bg-fill-hover hover:text-foreground disabled:opacity-50">
                  <Plus className="size-4" />
                  Add someone
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 p-0">
                <Command>
                  <CommandInput placeholder="Search people…" />
                  <CommandList>
                    <CommandEmpty>Nobody else to add.</CommandEmpty>
                    {available.map((person) => (
                      <CommandItem key={person.id} value={`${person.full_name} ${person.designation ?? ""}`} onSelect={() => add(person)}>
                        <MemberAvatar userId={person.id} name={person.full_name} avatar={person.avatar} size="sm" />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{person.full_name}</span>
                          {person.designation ? <span className="truncate text-xs text-muted-foreground">{person.designation}</span> : null}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          ) : null}

          <details className="group text-xs text-muted-foreground">
            <summary className="cursor-pointer list-none select-none hover:text-foreground">
              <span className="underline decoration-dotted underline-offset-4">What the icons mean</span>
            </summary>
            <ul className="mt-2 flex flex-col gap-1.5">
              <li className="flex gap-2"><Star className="mt-0.5 size-3.5 shrink-0" />Lead: the client&apos;s main people, shown first.</li>
              <li className="flex gap-2"><KeyRound className="mt-0.5 size-3.5 shrink-0" />Vault: the client&apos;s logins, Pricing and Internal notes.</li>
              <li className="flex gap-2"><Receipt className="mt-0.5 size-3.5 shrink-0" />Invoices: sees and creates this client&apos;s invoices.</li>
              <li className="pl-5.5">The discipline picks their briefing, the rules they&apos;re told about and the plans they do.</li>
            </ul>
          </details>
        </DialogBody>
        <DialogFooter>
          {canManage ? (
            <>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>Cancel</Button>
              <Button type="button" onClick={save} disabled={pending || !dirty}>{pending ? "Saving…" : "Save"}</Button>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>Close</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemoveButton({ name, className, onClick }: { name: string; className?: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" className={cn("shrink-0 text-muted-foreground", className)} aria-label={`Remove ${name}`} onClick={onClick}>
      <X />
    </Button>
  );
}

/** A small on/off icon button with a tooltip-style title. */
function IconToggle({ label, pressed, disabled, onChange, children }: { label: string; pressed: boolean; disabled?: boolean; onChange: (value: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => onChange(!pressed)}
      className={cn(
        "grid size-8 place-items-center rounded-md transition-colors [&_svg]:size-4 disabled:cursor-default",
        pressed ? "bg-fill-active text-foreground ring-1 ring-inset ring-line-strong" : "text-muted-foreground/60 hover:bg-fill-hover hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
