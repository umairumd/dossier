"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, MessageSquare, Paperclip, Plus, RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Field, FieldRow } from "@/components/shared/form-field";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addDeliverable, assignDeliverable, createMonthDeliverables, setDeliverableDue, setDeliverableStage } from "@/lib/actions/clients/work";
import { DELIVERABLE_STAGES, type ClientService, type Deliverable, type DeliverableStage, type TimelinePerson } from "@/lib/clients/model";
import { cn } from "@/lib/utils";

const STAGE_TONE: Record<DeliverableStage, string> = {
  todo: "text-muted-foreground ring-edge",
  in_progress: "text-info ring-info/30 bg-info/8",
  internal_review: "text-info ring-info/30 bg-info/8",
  client_review: "text-warn ring-warn/30 bg-warn/8",
  changes: "text-danger ring-danger/30 bg-danger/8",
  approved: "text-ok ring-ok/30 bg-ok/8",
  delivered: "text-ok ring-ok/30 bg-ok/12",
};

function monthLabel(period: string): string {
  return new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shift(period: string, months: number): string {
  const date = new Date(`${period}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * The month's deliverables, grouped by service: where each one is
 * (To do → … → Delivered), who does it and when it's due. The same items
 * are tasks: people see them on their own Tasks board too.
 */
export function DeliverablesCard({
  clientId,
  period,
  today,
  deliverables,
  services,
  people,
  plannedCount,
}: {
  clientId: string;
  period: string;
  today: string;
  deliverables: Deliverable[];
  services: ClientService[];
  people: TimelinePerson[];
  /** How many deliverables the active plans make in this month (to offer "Make them now"). */
  plannedCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState<{ title: string; serviceId: string; dueDate: string; ownerId: string } | null>(null);
  const [stageFilter, setStageFilter] = useState<"open" | "all">("all");

  const go = (to: string) => router.push(`/clients/${clientId}/work?month=${to}`);
  const serviceName = useMemo(() => new Map(services.map((s) => [s.id, s.name])), [services]);

  const shown = deliverables.filter((d) => stageFilter === "all" || (d.stage !== "approved" && d.stage !== "delivered"));
  const groups = useMemo(() => {
    const map = new Map<string, Deliverable[]>();
    for (const d of shown) {
      const key = d.serviceId ? (serviceName.get(d.serviceId) ?? "Other") : "Other";
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return [...map.entries()];
  }, [shown, serviceName]);

  const done = deliverables.filter((d) => d.stage === "approved" || d.stage === "delivered").length;
  const late = deliverables.filter((d) => d.dueDate && d.dueDate < today && d.stage !== "approved" && d.stage !== "delivered").length;
  const missing = Math.max(0, plannedCount - deliverables.filter((d) => d.period === period && d.planId).length);

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error ?? "Couldn't do that.");
      else if (done) toast.success(done);
      router.refresh();
    });

  const make = () =>
    startTransition(async () => {
      const result = await createMonthDeliverables(clientId, period);
      if (!result.ok) toast.error(result.error);
      else toast.success(result.created ? `${result.created} deliverable${result.created === 1 ? "" : "s"} made for ${monthLabel(period)}.` : "Everything planned is already there.");
      router.refresh();
    });

  const saveExtra = () =>
    startTransition(async () => {
      if (!adding) return;
      const result = await addDeliverable(clientId, { title: adding.title, serviceId: adding.serviceId || null, period, dueDate: adding.dueDate || null, ownerId: adding.ownerId || null });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Deliverable added.");
      setAdding(null);
      router.refresh();
    });

  return (
    <Card>
      <CardTitleHeader
        title={
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Previous month" title="Previous month" onClick={() => go(shift(period, -1))}><ChevronLeft /></Button>
            <span className="min-w-32 text-center">{monthLabel(period)}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Next month" title="Next month" onClick={() => go(shift(period, 1))}><ChevronRight /></Button>
          </span>
        }
        aside={
          <span className="flex flex-wrap items-center gap-2">
            {missing > 0 ? (
              <Button size="sm" onClick={make} disabled={pending}>
                <Sparkles data-icon="inline-start" />
                Make {missing} from the plans
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => setAdding({ title: "", serviceId: services[0]?.id ?? "", dueDate: "", ownerId: "" })}>
              <Plus data-icon="inline-start" />
              Add one
            </Button>
          </span>
        }
      />
      <CardContent className="flex flex-col gap-4">
        {deliverables.length ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex min-w-48 flex-1 items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-fill-active" role="progressbar" aria-valuemin={0} aria-valuemax={deliverables.length} aria-valuenow={done} aria-label="Done this month">
                <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${Math.round((done / deliverables.length) * 100)}%` }} />
              </div>
              <span className="text-sm tabular-nums">{done} of {deliverables.length} done</span>
              {late ? <span className="text-sm text-danger">{late} late</span> : null}
            </div>
            <div className="flex gap-1.5">
              {(["all", "open"] as const).map((key) => (
                <button key={key} type="button" aria-pressed={stageFilter === key} onClick={() => setStageFilter(key)} className={cn("h-7 rounded-full px-2.5 text-xs ring-1 ring-inset", stageFilter === key ? "bg-fill-active text-foreground ring-line-strong" : "text-muted-foreground ring-edge hover:text-foreground")}>
                  {key === "all" ? "All" : "Still open"}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {deliverables.length === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-line-strong p-5">
            <p className="text-sm font-medium">Nothing for {monthLabel(period)} yet</p>
            <p className="text-sm text-muted-foreground">
              {plannedCount
                ? `The plans make ${plannedCount} deliverable${plannedCount === 1 ? "" : "s"} this month. They're made on the 1st automatically, or now.`
                : "Plan what each service delivers (above), or add a one-off deliverable."}
            </p>
          </div>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everything this month is approved or delivered.</p>
        ) : (
          groups.map(([name, items]) => (
            <section key={name} className="flex flex-col gap-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">{name}</h3>
              <ul className="flex flex-col divide-y divide-edge rounded-xl ring-1 ring-inset ring-edge">
                {items.map((d) => {
                  const overdue = d.dueDate && d.dueDate < today && d.stage !== "approved" && d.stage !== "delivered";
                  return (
                    <li key={d.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_9.5rem_8rem_8.5rem]">
                      <div className="col-span-2 min-w-0 sm:col-span-1">
                        <Link href={`/tasks?task=${d.id}`} className="block truncate text-sm hover:underline underline-offset-4">{d.title}</Link>
                        <span className="flex items-center gap-2.5 text-xs text-muted-foreground">
                          {d.revisions ? <span className="flex items-center gap-1" title="Rounds of changes"><RotateCcw className="size-3" aria-hidden />{d.revisions}</span> : null}
                          {d.commentCount ? <span className="flex items-center gap-1"><MessageSquare className="size-3" aria-hidden />{d.commentCount}</span> : null}
                          {d.fileCount ? <span className="flex items-center gap-1"><Paperclip className="size-3" aria-hidden />{d.fileCount}</span> : null}
                          {d.period === "once" ? <span>One-off</span> : null}
                        </span>
                      </div>
                      <Select value={d.stage} onValueChange={(v) => run(() => setDeliverableStage(clientId, d.id, v as DeliverableStage))} disabled={pending}>
                        <SelectTrigger size="sm" aria-label={`Stage of ${d.title}`} className={cn("w-full ring-1 ring-inset", STAGE_TONE[d.stage])}><SelectValue /></SelectTrigger>
                        <SelectContent>{DELIVERABLE_STAGES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent>
                      </Select>
                      <Select value={d.owner?.id ?? "none"} onValueChange={(v) => run(() => assignDeliverable(clientId, d.id, v === "none" ? null : v))} disabled={pending}>
                        <SelectTrigger size="sm" aria-label={`Who does ${d.title}`} className="w-full">
                          {d.owner ? (
                            <span className="flex min-w-0 items-center gap-1.5">
                              <MemberAvatar userId={d.owner.id} name={d.owner.name} avatar={d.owner.avatar} size="xs" />
                              <span className="truncate">{d.owner.name.split(" ")[0]}</span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Unassigned</span>
                          )}
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Input
                        type="date"
                        aria-label={`Due date of ${d.title}`}
                        defaultValue={d.dueDate ?? ""}
                        key={d.dueDate ?? "none"}
                        onBlur={(e) => {
                          const value = e.target.value || null;
                          if (value !== d.dueDate) run(() => setDeliverableDue(clientId, d.id, value));
                        }}
                        className={cn("col-span-2 h-8 text-xs sm:col-span-1", overdue && "text-danger")}
                        title={d.dueDate ? `Due ${shortDate(d.dueDate)}` : "No due date"}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
        {pending ? <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><RefreshCw className="size-3 animate-spin" aria-hidden />Saving…</p> : null}
      </CardContent>

      <Dialog open={adding !== null} onOpenChange={(o) => (o ? null : setAdding(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a deliverable</DialogTitle>
            <DialogDescription>A one-off for {monthLabel(period)}, outside the plans. It becomes a task like the others.</DialogDescription>
          </DialogHeader>
          {adding ? (
            <DialogBody>
              <Field label="What" htmlFor="extra-title" required>
                <Input id="extra-title" value={adding.title} maxLength={200} placeholder="Holiday post" onChange={(e) => setAdding({ ...adding, title: e.target.value })} />
              </Field>
              <FieldRow>
                <Field label="Service" htmlFor="extra-service">
                  <Select value={adding.serviceId || "none"} onValueChange={(v) => setAdding({ ...adding, serviceId: v === "none" ? "" : v })}>
                    <SelectTrigger id="extra-service" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {services.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Due" htmlFor="extra-due">
                  <Input id="extra-due" type="date" value={adding.dueDate} onChange={(e) => setAdding({ ...adding, dueDate: e.target.value })} />
                </Field>
              </FieldRow>
              <Field label="Who does it" htmlFor="extra-owner">
                <Select value={adding.ownerId || "none"} onValueChange={(v) => setAdding({ ...adding, ownerId: v === "none" ? "" : v })}>
                  <SelectTrigger id="extra-owner" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {people.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(null)} disabled={pending}>Cancel</Button>
            <Button onClick={saveExtra} disabled={pending || !adding?.title.trim()}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
