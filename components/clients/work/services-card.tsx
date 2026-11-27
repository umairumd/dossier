"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Layers, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { Field, FieldRow } from "@/components/shared/form-field";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { removeClientService, removeDeliverablePlan, saveClientService, saveDeliverablePlan, type PlanInput, type ServiceInput } from "@/lib/actions/clients/work";
import { DISCIPLINES, DISCIPLINE_LABEL } from "@/lib/clients/disciplines";
import { formatMoney } from "@/lib/clients/money";
import {
  CHANNEL_PLATFORMS,
  PLAN_CADENCES,
  PRICE_CYCLES,
  SERVICE_STATUSES,
  SERVICE_TYPES,
  type ClientChannel,
  type ClientService,
  type DeliverablePlan,
  type TimelinePerson,
} from "@/lib/clients/model";
import { CURRENCIES } from "@/lib/clients/money";
import { cn } from "@/lib/utils";

type ServiceDraft = ServiceInput & { id: string | null; openedAt: string | null };
type PlanDraft = PlanInput & { id: string | null; openedAt: string | null; quantityText: string };

const STATUS_TONE: Record<string, string> = {
  active: "bg-ok/12 text-ok ring-ok/30",
  planned: "bg-info/12 text-info ring-info/30",
  paused: "bg-warn/12 text-warn ring-warn/30",
  ended: "bg-fill-active text-muted-foreground ring-line-strong",
};

const CYCLE_SUFFIX: Record<string, string> = { monthly: "/ month", quarterly: "/ quarter", yearly: "/ year", one_off: "one-off", project: "per project" };

const label = <T extends { key: string; label: string }>(list: T[], key: string | null | undefined) => list.find((x) => x.key === key)?.label ?? "";

function cadenceText(plan: Pick<DeliverablePlan, "quantity" | "cadence">): string {
  return `${plan.quantity} ${label(PLAN_CADENCES, plan.cadence)}`;
}

/**
 * What we do for the client (services) and what each produces (plans):
 * "Social media: 12 feed posts a month, 4 reels a month". Plans make the
 * month's deliverables. Prices only for people who bill the client.
 */
export function ServicesCard({
  clientId,
  currency,
  services,
  channels,
  people,
  canBill,
  canRemove,
}: {
  clientId: string;
  currency: string;
  services: ClientService[];
  channels: ClientChannel[];
  /** Who can do the work: the crew and people with every client. */
  people: TimelinePerson[];
  canBill: boolean;
  canRemove: boolean;
}) {
  const router = useRouter();
  const [service, setService] = useState<ServiceDraft | null>(null);
  const [plan, setPlan] = useState<PlanDraft | null>(null);
  const [pending, startTransition] = useTransition();
  const personBy = new Map(people.map((p) => [p.id, p]));
  const channelBy = new Map(channels.map((c) => [c.id, c]));

  const newService = (): ServiceDraft => ({
    id: null,
    openedAt: null,
    name: "",
    type: "social",
    status: "active",
    startsOn: null,
    endsOn: null,
    leadId: null,
    notes: "",
    price: canBill ? { amount: "", currency, cycle: "monthly", invoiceLabel: "" } : null,
  });

  const editService = (s: ClientService): ServiceDraft => ({
    id: s.id,
    openedAt: s.updatedAt,
    name: s.name,
    type: s.type,
    status: s.status,
    startsOn: s.startsOn,
    endsOn: s.endsOn,
    leadId: s.leadId,
    notes: s.notes ?? "",
    price: canBill ? { amount: s.price?.amount === null || s.price?.amount === undefined ? "" : String(s.price.amount), currency: s.price?.currency ?? currency, cycle: s.price?.cycle ?? "monthly", invoiceLabel: s.price?.invoiceLabel ?? "" } : null,
  });

  const newPlan = (serviceId: string): PlanDraft => ({ id: null, openedAt: null, serviceId, title: "", quantity: 1, quantityText: "1", cadence: "monthly", discipline: null, channelIds: [], specs: "", assigneeId: null, active: true });
  const editPlan = (p: DeliverablePlan): PlanDraft => ({ id: p.id, openedAt: p.updatedAt, serviceId: p.serviceId, title: p.title, quantity: p.quantity, quantityText: String(p.quantity), cadence: p.cadence, discipline: p.discipline, channelIds: p.channelIds, specs: p.specs ?? "", assigneeId: p.assigneeId, active: p.active });

  const saveService = () =>
    startTransition(async () => {
      if (!service) return;
      const { id, openedAt, ...input } = service;
      const result = await saveClientService(clientId, id, input, openedAt);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(id ? "Service saved." : "Service added. Now plan what it delivers.");
      setService(null);
      router.refresh();
    });

  const savePlan = () =>
    startTransition(async () => {
      if (!plan) return;
      const { id, openedAt, quantityText, ...input } = plan;
      const result = await saveDeliverablePlan(clientId, id, { ...input, quantity: Number(quantityText) }, openedAt);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(id ? "Plan saved." : "Plan added. Its deliverables are made at the start of each month, or now from the month below.");
      setPlan(null);
      router.refresh();
    });

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error ?? "Couldn't do that.");
      else toast.success(done);
      router.refresh();
    });

  return (
    <Card>
      <CardTitleHeader
        title="Services and plans"
        aside={
          <Button size="sm" variant="outline" onClick={() => setService(newService())}>
            <Plus data-icon="inline-start" />
            Add service
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-3">
        {services.length === 0 ? (
          <p className="text-sm text-muted-foreground">No services yet. Add what we do for this client (social media, ads, website…), then plan what each one delivers every month.</p>
        ) : (
          services.map((s) => {
            const lead = s.leadId ? personBy.get(s.leadId) : null;
            return (
              <section key={s.id} className="rounded-xl ring-1 ring-inset ring-edge">
                <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{s.name}</span>
                      <span className={cn("rounded-full px-2 text-[11px] leading-5 ring-1 ring-inset", STATUS_TONE[s.status])}>{label(SERVICE_STATUSES, s.status)}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span>{label(SERVICE_TYPES, s.type)}</span>
                      {s.startsOn ? <span>since {new Date(`${s.startsOn}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })}</span> : null}
                      {s.endsOn ? <span>until {new Date(`${s.endsOn}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span> : null}
                      {lead ? <span>lead {lead.name}</span> : null}
                    </span>
                  </span>
                  {s.price && s.price.amount !== null ? (
                    <span className="text-sm tabular-nums">
                      {formatMoney(s.price.amount, s.price.currency ?? currency)}
                      <span className="text-xs text-muted-foreground"> {CYCLE_SUFFIX[s.price.cycle] ?? ""}</span>
                    </span>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${s.name}`} title="More" className="text-muted-foreground" disabled={pending}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setService(editService(s))}>Edit service</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setPlan(newPlan(s.id))}>Add a plan</DropdownMenuItem>
                      {canRemove ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => run(() => removeClientService(clientId, s.id), "Service removed. Its deliverables stay in Tasks.")}>Remove service</DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </header>
                <ul className="flex flex-col divide-y divide-edge border-t border-edge">
                  {s.plans.map((p) => {
                    const who = p.assigneeId ? personBy.get(p.assigneeId) : null;
                    const where = p.channelIds.map((id) => channelBy.get(id)).filter(Boolean).map((c) => `${label(CHANNEL_PLATFORMS, c!.platform)}${c!.handle ? ` @${c!.handle.replace(/^@/, "")}` : ""}`);
                    return (
                      <li key={p.id} className={cn("flex items-center gap-3 px-4 py-2.5", !p.active && "opacity-60")}>
                        <Layers className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">
                            <b className="font-medium">{p.title}</b> · {cadenceText(p)}
                            {!p.active ? <span className="text-muted-foreground"> · paused</span> : null}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[p.discipline ? DISCIPLINE_LABEL[p.discipline] : null, where.join(", ") || null, p.specs].filter(Boolean).join(" · ") || "No details yet"}
                          </span>
                        </span>
                        {who ? <MemberAvatar userId={who.id} name={who.name} avatar={who.avatar} size="xs" /> : <span className="text-xs text-muted-foreground">Unassigned</span>}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.title}`} title="More" className="text-muted-foreground" disabled={pending}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setPlan(editPlan(p))}>Edit plan</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => run(() => removeDeliverablePlan(clientId, p.id), "Plan removed. Deliverables already made stay.")}>Remove plan</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </li>
                    );
                  })}
                  <li className="px-4 py-2">
                    <Button variant="ghost" size="sm" onClick={() => setPlan(newPlan(s.id))}>
                      <Plus data-icon="inline-start" />
                      {s.plans.length ? "Add plan" : "Plan what this service delivers"}
                    </Button>
                  </li>
                </ul>
              </section>
            );
          })
        )}
      </CardContent>

      <Dialog open={service !== null} onOpenChange={(o) => (o ? null : setService(null))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{service?.id ? "Edit service" : "Add a service"}</DialogTitle>
            <DialogDescription>What we do for the client. Plan its deliverables after saving.</DialogDescription>
          </DialogHeader>
          {service ? (
            <DialogBody>
              <Field label="Name" htmlFor="svc-name" required>
                <Input id="svc-name" value={service.name} maxLength={120} placeholder="Social media management" onChange={(e) => setService({ ...service, name: e.target.value })} />
              </Field>
              <FieldRow>
                <Field label="Type" htmlFor="svc-type">
                  <Select value={service.type} onValueChange={(v) => setService({ ...service, type: v })}>
                    <SelectTrigger id="svc-type" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{SERVICE_TYPES.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="Status" htmlFor="svc-status">
                  <Select value={service.status} onValueChange={(v) => setService({ ...service, status: v })}>
                    <SelectTrigger id="svc-status" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{SERVICE_STATUSES.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Starts" htmlFor="svc-start">
                  <Input id="svc-start" type="date" value={service.startsOn ?? ""} onChange={(e) => setService({ ...service, startsOn: e.target.value || null })} />
                </Field>
                <Field label="Ends" htmlFor="svc-end" hint="Leave empty while it runs.">
                  <Input id="svc-end" type="date" value={service.endsOn ?? ""} onChange={(e) => setService({ ...service, endsOn: e.target.value || null })} />
                </Field>
              </FieldRow>
              <Field label="Lead" htmlFor="svc-lead">
                <Select value={service.leadId ?? "none"} onValueChange={(v) => setService({ ...service, leadId: v === "none" ? null : v })}>
                  <SelectTrigger id="svc-lead" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nobody yet</SelectItem>
                    {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {service.price ? (
                <div className="flex flex-col gap-3 rounded-xl bg-fill-subtle p-3 ring-1 ring-inset ring-edge">
                  <p className="text-xs text-muted-foreground">Price. Only people who bill this client see it. New invoices can add it as a line.</p>
                  <FieldRow>
                    <Field label="Amount" htmlFor="svc-amount">
                      <Input id="svc-amount" inputMode="decimal" value={service.price.amount} placeholder="0.00" onChange={(e) => setService({ ...service, price: { ...service.price!, amount: e.target.value } })} />
                    </Field>
                    <Field label="Every" htmlFor="svc-cycle">
                      <div className="flex gap-2">
                        <Select value={service.price.currency} onValueChange={(v) => setService({ ...service, price: { ...service.price!, currency: v } })}>
                          <SelectTrigger aria-label="Currency" className="w-24"><SelectValue /></SelectTrigger>
                          <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                        </Select>
                        <Select value={service.price.cycle} onValueChange={(v) => setService({ ...service, price: { ...service.price!, cycle: v } })}>
                          <SelectTrigger id="svc-cycle" className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
                          <SelectContent>{PRICE_CYCLES.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    </Field>
                  </FieldRow>
                  <Field label="Line on invoices" htmlFor="svc-invoice-label" hint="Leave empty to use the service name.">
                    <Input id="svc-invoice-label" value={service.price.invoiceLabel} maxLength={200} placeholder="Marketing - All Branches" onChange={(e) => setService({ ...service, price: { ...service.price!, invoiceLabel: e.target.value } })} />
                  </Field>
                </div>
              ) : null}
              <Field label="Notes" htmlFor="svc-notes">
                <Textarea id="svc-notes" value={service.notes} rows={2} maxLength={2000} placeholder="What's in, what's out, anything special." onChange={(e) => setService({ ...service, notes: e.target.value })} />
              </Field>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setService(null)} disabled={pending}>Cancel</Button>
            <Button onClick={saveService} disabled={pending || !service?.name.trim()}>{pending ? "Saving…" : service?.id ? "Save" : "Add service"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={plan !== null} onOpenChange={(o) => (o ? null : setPlan(null))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{plan?.id ? "Edit plan" : "Plan a deliverable"}</DialogTitle>
            <DialogDescription>Each month Dossier makes these as tasks for the person who does them. Changes apply from the next month made.</DialogDescription>
          </DialogHeader>
          {plan ? (
            <DialogBody>
              <Field label="What" htmlFor="plan-title" required>
                <Input id="plan-title" value={plan.title} maxLength={120} placeholder="Feed post, Reel, Monthly report…" onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
              </Field>
              <FieldRow>
                <Field label="How many" htmlFor="plan-qty" required>
                  <Input id="plan-qty" inputMode="numeric" value={plan.quantityText} onChange={(e) => setPlan({ ...plan, quantityText: e.target.value.replace(/[^\d]/g, "").slice(0, 2) })} />
                </Field>
                <Field label="How often" htmlFor="plan-cadence">
                  <Select value={plan.cadence} onValueChange={(v) => setPlan({ ...plan, cadence: v })}>
                    <SelectTrigger id="plan-cadence" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{PLAN_CADENCES.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Discipline" htmlFor="plan-discipline">
                  <Select value={plan.discipline ?? "none"} onValueChange={(v) => setPlan({ ...plan, discipline: v === "none" ? null : v })}>
                    <SelectTrigger id="plan-discipline" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Any</SelectItem>
                      {DISCIPLINES.map((d) => <SelectItem key={d} value={d}>{DISCIPLINE_LABEL[d]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Who does it" htmlFor="plan-assignee">
                  <Select value={plan.assigneeId ?? "none"} onValueChange={(v) => setPlan({ ...plan, assigneeId: v === "none" ? null : v })}>
                    <SelectTrigger id="plan-assignee" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Unassigned</SelectItem>
                      {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </FieldRow>
              {channels.length ? (
                <Field label="Published on">
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {channels.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={plan.channelIds.includes(c.id)}
                          onCheckedChange={(v) => setPlan({ ...plan, channelIds: v === true ? [...plan.channelIds, c.id] : plan.channelIds.filter((x) => x !== c.id) })}
                        />
                        {label(CHANNEL_PLATFORMS, c.platform)}{c.handle ? ` @${c.handle.replace(/^@/, "")}` : ""}
                      </label>
                    ))}
                  </div>
                </Field>
              ) : null}
              <Field label="Specs" htmlFor="plan-specs" hint="Sizes, formats, length: what done looks like.">
                <Textarea id="plan-specs" value={plan.specs} rows={2} maxLength={1000} placeholder="1080×1350, carousel up to 5 slides, caption + 5 hashtags" onChange={(e) => setPlan({ ...plan, specs: e.target.value })} />
              </Field>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="flex flex-col">
                  Active
                  <span className="text-xs text-muted-foreground">Paused plans make nothing.</span>
                </span>
                <Switch checked={plan.active} onCheckedChange={(v) => setPlan({ ...plan, active: v === true })} aria-label="Active" />
              </label>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlan(null)} disabled={pending}>Cancel</Button>
            <Button onClick={savePlan} disabled={pending || !plan?.title.trim() || !Number(plan?.quantityText)}>{pending ? "Saving…" : plan?.id ? "Save" : "Add plan"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
