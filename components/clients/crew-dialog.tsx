"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, Receipt, X } from "lucide-react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { saveClientCrew } from "@/lib/actions/clients/clients";
import type { ClientManager, ClientRow, CrewMember, CrewRole } from "@/lib/clients/types";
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
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{client.name} · Crew</DialogTitle>
          <DialogDescription>Who works on this client and what each person may open. Being on the crew is enough to see the client.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto">
          {canManage ? (
            <Popover open={adding} onOpenChange={setAdding}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" className="self-start" disabled={available.length === 0}>
                  <Plus data-icon="inline-start" />
                  Add someone
                </Button>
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

          {crew.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted-foreground">
              Nobody on this crew yet.{canManage ? " Add the people who work on this client." : ""}
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-edge rounded-lg ring-1 ring-inset ring-edge">
              {crew.map((m) => (
                <li key={m.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">
                    <MemberAvatar userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{m.full_name}</span>
                      <span className="truncate text-xs text-muted-foreground">{m.leader ? "Owner or admin · has everything" : (m.designation ?? "")}</span>
                    </span>
                    {canManage ? <RemoveButton name={m.full_name} className="sm:hidden" onClick={() => setCrew((list) => list.filter((x) => x.id !== m.id))} /> : null}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Select value={m.crewRole} disabled={!canManage} onValueChange={(v) => patch(m.id, { crewRole: v as CrewRole })}>
                      <SelectTrigger size="sm" className="w-28" aria-label={`${m.full_name}'s role`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="lead">Lead</SelectItem>
                        <SelectItem value="member">Member</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={m.discipline ?? "none"} disabled={!canManage} onValueChange={(v) => patch(m.id, { discipline: v === "none" ? null : (v as Discipline) })}>
                      <SelectTrigger size="sm" className="w-32" aria-label={`What ${m.full_name} does on this client`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No discipline</SelectItem>
                        {DISCIPLINES.map((d) => <SelectItem key={d} value={d}>{DISCIPLINE_LABEL[d]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Permission label="Vault" icon={<KeyRound className="size-3.5" />} checked={m.vault} locked={m.leader || !canManage} onChange={(v) => patch(m.id, { vault: v })} />
                    <Permission label="Invoices" icon={<Receipt className="size-3.5" />} checked={m.invoices} locked={m.leader || !canManage} onChange={(v) => patch(m.id, { invoices: v })} />
                    {canManage ? <RemoveButton name={m.full_name} className="max-sm:hidden" onClick={() => setCrew((list) => list.filter((x) => x.id !== m.id))} /> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <dl className="grid gap-x-6 gap-y-2 text-xs text-muted-foreground sm:grid-cols-2">
            <div><dt className="inline font-medium text-foreground">Lead · </dt><dd className="inline">the client&apos;s main people, shown first. Any number.</dd></div>
            <div><dt className="inline font-medium text-foreground">Member · </dt><dd className="inline">sees the client: overview, work, brand, profile, files, feedback, proposals and activity.</dd></div>
            <div><dt className="inline font-medium text-foreground">Discipline · </dt><dd className="inline">what they do here. Picks their briefing, the rules they&apos;re told about and the plans they do.</dd></div>
            <div><dt className="inline font-medium text-foreground">Vault · </dt><dd className="inline">the client&apos;s logins (with two-step sign-in), Pricing and Internal notes.</dd></div>
            <div><dt className="inline font-medium text-foreground">Invoices · </dt><dd className="inline">sees and creates this client&apos;s invoices and its money.</dd></div>
          </dl>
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

function Permission({ label, icon, checked, locked, onChange }: { label: string; icon: React.ReactNode; checked: boolean; locked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className={cn("flex items-center gap-1.5 text-xs", checked ? "text-foreground" : "text-muted-foreground", locked && "cursor-default")}>
      <Switch checked={checked} disabled={locked} onCheckedChange={(v) => onChange(v === true)} aria-label={label} />
      <span className="flex items-center gap-1">{icon}{label}</span>
    </label>
  );
}
