"use client";

import { useMemo, useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Hand, MessageSquare, MoreHorizontal, Paperclip, Plus, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { SegmentedFilter } from "@/components/shared/segmented-filter";
import { DueLabel } from "@/components/tasks/task-bits";
import { prefetchTask } from "@/components/tasks/task-cache";
import { NewTaskDialog, type TaskComposeData } from "@/components/tasks/new-task-dialog";
import { TaskWindow } from "@/components/tasks/task-window";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { addDeliverable, assignDeliverable, createMonthDeliverables, setDeliverableStage } from "@/lib/actions/clients/work";
import { DISCIPLINE_LABEL, type Discipline } from "@/lib/clients/disciplines";
import { DELIVERABLE_STAGES, stageToStatus, type ClientService, type Deliverable, type DeliverableStage, type TimelinePerson } from "@/lib/clients/model";
import { cn } from "@/lib/utils";

/** Five columns over the seven stages: the board stays readable, the card shows the exact stage. */
const COLUMNS: { key: string; label: string; stages: DeliverableStage[]; drop: DeliverableStage; hint: string }[] = [
  { key: "todo", label: "To do", stages: ["todo"], drop: "todo", hint: "Nothing waiting" },
  { key: "doing", label: "In progress", stages: ["in_progress"], drop: "in_progress", hint: "Nobody on it yet" },
  { key: "review", label: "Review", stages: ["internal_review"], drop: "internal_review", hint: "Nothing to check" },
  { key: "client", label: "With the client", stages: ["client_review", "changes"], drop: "client_review", hint: "Nothing sent" },
  { key: "done", label: "Done", stages: ["approved", "delivered"], drop: "delivered", hint: "Nothing finished yet" },
];
const columnOf = (stage: DeliverableStage) => COLUMNS.find((c) => c.stages.includes(stage)) ?? COLUMNS[0];
const isFinished = (stage: DeliverableStage) => stage === "approved" || stage === "delivered";

const SUB_STAGE: Partial<Record<DeliverableStage, string>> = {
  changes: "bg-danger/12 text-danger",
  approved: "bg-ok/12 text-ok",
  client_review: "bg-warn/12 text-warn",
};

function monthLabel(period: string): string {
  return new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shift(period: string, months: number): string {
  const date = new Date(`${period}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

export type CrewForBoard = { id: string; name: string; avatar: unknown | null; discipline: Discipline | null };

/**
 * The client's work as a board, one month at a time. Every card is a task:
 * it is on its owner's Tasks too, and moving it here or there moves it in
 * both places. Cards open the full task (comments, subtasks, files); new
 * work goes out from "New task" (with people, dates, details) or a quick
 * title at the foot of any column.
 */
export function WorkBoard({
  clientId,
  clientName,
  period,
  today,
  viewerId,
  deliverables,
  services,
  people,
  crew,
  plannedCount,
  boards,
}: {
  clientId: string;
  clientName: string;
  period: string;
  today: string;
  viewerId: string;
  deliverables: Deliverable[];
  services: ClientService[];
  /** Everyone who can see the client: who work can go to. */
  people: TimelinePerson[];
  /** The crew, for the people filter (with what each does here). */
  crew: CrewForBoard[];
  plannedCount: number;
  boards: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Optimistic moves, kept only until the server's copy changes (then it wins).
  const [moved, setMoved] = useState<Record<string, { to: DeliverableStage; from: DeliverableStage }>>({});
  const [over, setOver] = useState<string | null>(null);
  const [who, setWho] = useState<string>("all");
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [phoneColumn, setPhoneColumn] = useState<string>("todo");
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ stage: DeliverableStage } | null>(null);
  const [quick, setQuick] = useState<{ column: string; title: string } | null>(null);

  const serviceName = useMemo(() => new Map(services.map((s) => [s.id, s.name])), [services]);
  const live = deliverables.map((d) => (moved[d.id] && moved[d.id].from === d.stage ? { ...d, stage: moved[d.id].to } : d));
  const shown = live.filter(
    (d) =>
      (who === "all" || (who === "none" ? !d.owner : d.owner?.id === who)) &&
      (serviceFilter === "all" || (serviceFilter === "none" ? !d.serviceId : d.serviceId === serviceFilter)),
  );

  const done = live.filter((d) => isFinished(d.stage)).length;
  const late = live.filter((d) => d.dueDate && d.dueDate < today && !isFinished(d.stage)).length;
  const unassigned = live.filter((d) => !d.owner && !isFinished(d.stage)).length;
  const missing = Math.max(0, plannedCount - live.filter((d) => d.period === period && d.planId).length);
  const openFor = (id: string) => live.filter((d) => d.owner?.id === id && !isFinished(d.stage)).length;

  const refreshAfter = (action: () => Promise<{ ok: boolean; error?: string }>, success?: string, undo?: () => void) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "Couldn't do that.");
        undo?.();
      } else if (success) toast.success(success);
      router.refresh();
    });

  const moveTo = (d: Deliverable, stage: DeliverableStage) => {
    if (d.stage === stage) return;
    setMoved((m) => ({ ...m, [d.id]: { to: stage, from: deliverables.find((x) => x.id === d.id)?.stage ?? d.stage } }));
    refreshAfter(
      () => setDeliverableStage(clientId, d.id, stage),
      undefined,
      () => setMoved((m) => {
        const next = { ...m };
        delete next[d.id];
        return next;
      }),
    );
  };

  const drop = (column: (typeof COLUMNS)[number], event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setOver(null);
    const id = event.dataTransfer.getData("text/deliverable-id");
    const d = live.find((x) => x.id === id);
    if (!d || column.stages.includes(d.stage)) return;
    moveTo(d, column.drop);
  };

  const make = () =>
    startTransition(async () => {
      const result = await createMonthDeliverables(clientId, period);
      if (!result.ok) toast.error(result.error);
      else toast.success(result.created ? `${result.created} made from the plans.` : "Everything planned is already there.");
      router.refresh();
    });

  const addQuick = (stage: DeliverableStage) => {
    if (!quick?.title.trim()) return;
    const title = quick.title.trim();
    setQuick({ column: quick.column, title: "" });
    refreshAfter(
      () => addDeliverable(clientId, { title, serviceId: serviceFilter !== "all" && serviceFilter !== "none" ? serviceFilter : (services.length === 1 ? services[0].id : null), period, dueDate: null, ownerId: who !== "all" && who !== "none" ? who : null, stage }),
      undefined,
    );
  };

  const compose: TaskComposeData = {
    people: people.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, departmentIds: [] })),
    departments: [],
    designations: [],
    canOpenToGroups: false,
    isTeamLead: true,
    boards,
  };

  const card = (d: Deliverable) => {
    const overdue = Boolean(d.dueDate && d.dueDate < today && !isFinished(d.stage));
    const sub = SUB_STAGE[d.stage] && columnOf(d.stage).stages.length > 1 ? d.stage : null;
    return (
      <div
        key={d.id}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData("text/deliverable-id", d.id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onPointerEnter={() => prefetchTask(d.id)}
        className={cn(
          "group relative flex cursor-grab flex-col gap-2 rounded-lg bg-card p-3 ring-1 ring-inset ring-edge transition-colors hover:bg-fill-hover active:cursor-grabbing",
          overdue && "ring-danger/40",
          !d.owner && "bg-transparent [border-style:dashed] ring-line-strong",
          d.owner?.id === viewerId && "ring-foreground/25",
          isFinished(d.stage) && "opacity-70",
        )}
      >
        <button type="button" onClick={() => setOpenTask(d.id)} className="text-left text-sm leading-snug font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/50">
          {d.title}
        </button>
        {(sub || (services.length > 1 && d.serviceId) || d.period === "once") ? (
          <span className="-mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {sub ? <span className={cn("rounded-full px-1.5 text-[11px]", SUB_STAGE[sub])}>{DELIVERABLE_STAGES.find((s) => s.key === sub)?.label}</span> : null}
            {services.length > 1 && d.serviceId ? <span className="truncate">{serviceName.get(d.serviceId)}</span> : null}
            {d.period === "once" ? <span>One-off</span> : null}
          </span>
        ) : null}
        {d.stepsTotal ? (
          <span className="h-1 overflow-hidden rounded-full bg-fill-active" aria-label={`${d.stepsDone} of ${d.stepsTotal} subtasks`}>
            <span className="block h-full rounded-full bg-ok" style={{ width: `${Math.round((d.stepsDone / d.stepsTotal) * 100)}%` }} />
          </span>
        ) : null}
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {d.owner ? (
            <span className="flex min-w-0 items-center gap-1.5" title={d.owner.name}>
              <MemberAvatar userId={d.owner.id} name={d.owner.name} avatar={d.owner.avatar} size="xs" />
              <span className="truncate">{d.owner.id === viewerId ? "You" : d.owner.name.split(" ")[0]}</span>
            </span>
          ) : (
            <button
              type="button"
              className="relative z-10 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-foreground ring-1 ring-inset ring-line-strong hover:bg-fill-active"
              onClick={() => refreshAfter(() => assignDeliverable(clientId, d.id, viewerId), "It's yours. It's on your Tasks too.")}
            >
              <Hand className="size-3" aria-hidden />
              Take it
            </button>
          )}
          {d.stepsTotal ? <span className="tabular-nums">{d.stepsDone}/{d.stepsTotal}</span> : null}
          {d.commentCount ? <span className="flex items-center gap-0.5"><MessageSquare className="size-3" aria-hidden />{d.commentCount}</span> : null}
          {d.fileCount ? <span className="flex items-center gap-0.5"><Paperclip className="size-3" aria-hidden />{d.fileCount}</span> : null}
          {d.revisions ? <span className="flex items-center gap-0.5" title="Rounds of changes"><RotateCcw className="size-3" aria-hidden />{d.revisions}</span> : null}
          <span className="ml-auto flex items-center gap-1">
            {d.dueDate ? <DueLabel dueDate={d.dueDate} today={today} status={stageToStatus(d.stage)} className={overdue ? "text-danger" : undefined} /> : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label={`More for ${d.title}`} className="relative z-10 grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-fill-active hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100 max-md:opacity-100">
                  <MoreHorizontal className="size-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Move to</DropdownMenuLabel>
                {DELIVERABLE_STAGES.filter((s) => s.key !== d.stage).map((s) => (
                  <DropdownMenuItem key={s.key} onSelect={() => moveTo(d, s.key)}>{s.label}</DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                {d.owner?.id !== viewerId ? (
                  <DropdownMenuItem onSelect={() => refreshAfter(() => assignDeliverable(clientId, d.id, viewerId), "It's yours.")}>Give it to me</DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onSelect={() => setOpenTask(d.id)}>Open</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </span>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Month, progress and the two ways to send work out. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Previous month" title="Previous month" onClick={() => router.push(`/clients/${clientId}/work?month=${shift(period, -1)}`)}><ChevronLeft /></Button>
          <span className="min-w-36 text-center text-base font-semibold">{monthLabel(period)}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" title="Next month" onClick={() => router.push(`/clients/${clientId}/work?month=${shift(period, 1)}`)}><ChevronRight /></Button>
        </span>
        {live.length ? (
          <span className="flex min-w-48 flex-1 items-center gap-3 text-sm">
            <span className="h-1.5 max-w-56 flex-1 overflow-hidden rounded-full bg-fill-active" role="progressbar" aria-valuemin={0} aria-valuemax={live.length} aria-valuenow={done} aria-label="Done this month">
              <span className="block h-full rounded-full bg-ok transition-[width]" style={{ width: `${Math.round((done / live.length) * 100)}%` }} />
            </span>
            <span className="tabular-nums">{done} of {live.length} done</span>
            {late ? <span className="text-danger">{late} late</span> : null}
            {unassigned ? <span className="text-warn">{unassigned} unassigned</span> : null}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        <span className="flex flex-wrap items-center gap-2">
          {missing > 0 ? (
            <Button size="sm" variant="outline" onClick={make} disabled={pending}>
              <Sparkles data-icon="inline-start" />
              Make {missing} from the plans
            </Button>
          ) : null}
          <Button size="sm" onClick={() => setCreating({ stage: "todo" })}>
            <Plus data-icon="inline-start" />
            New task
          </Button>
        </span>
      </div>

      {/* Who: everyone's load at a glance; tap a face to see only their work. */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[{ id: "all", label: "Everyone", count: live.filter((d) => !isFinished(d.stage)).length }, ...crew.map((m) => ({ id: m.id, label: m.id === viewerId ? "You" : m.name.split(" ")[0], count: openFor(m.id), person: m }))].map((chip) => (
          <button
            key={chip.id}
            type="button"
            aria-pressed={who === chip.id}
            onClick={() => setWho(who === chip.id && chip.id !== "all" ? "all" : chip.id)}
            title={"person" in chip && chip.person.discipline ? DISCIPLINE_LABEL[chip.person.discipline] : undefined}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full pr-2.5 text-[13px] ring-1 ring-inset transition-colors",
              "person" in chip ? "pl-1" : "pl-2.5",
              who === chip.id ? "bg-fill-active text-foreground ring-line-strong" : "text-muted-foreground ring-edge hover:text-foreground",
            )}
          >
            {"person" in chip ? <MemberAvatar userId={chip.person.id} name={chip.person.name} avatar={chip.person.avatar} size="xs" /> : null}
            {chip.label}
            <span className="tabular-nums text-muted-foreground">{chip.count}</span>
          </button>
        ))}
        {unassigned ? (
          <button type="button" aria-pressed={who === "none"} onClick={() => setWho(who === "none" ? "all" : "none")} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] ring-1 ring-inset [border-style:dashed]", who === "none" ? "bg-fill-active text-foreground ring-line-strong" : "text-muted-foreground ring-line-strong hover:text-foreground")}>
            Unassigned <span className="tabular-nums">{unassigned}</span>
          </button>
        ) : null}
        {services.length > 1 ? (
          <select
            aria-label="Service"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="ml-auto h-8 rounded-lg bg-transparent px-2 text-[13px] text-muted-foreground ring-1 ring-inset ring-edge"
          >
            <option value="all">All services</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="none">No service</option>
          </select>
        ) : null}
      </div>

      <SegmentedFilter
        label="Column"
        value={phoneColumn}
        onChange={setPhoneColumn}
        className="md:hidden"
        options={COLUMNS.map((c) => ({ value: c.key, label: c.label, count: shown.filter((d) => c.stages.includes(d.stage)).length }))}
      />

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        {COLUMNS.map((column) => {
          const items = shown
            .filter((d) => column.stages.includes(d.stage))
            .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.title.localeCompare(b.title));
          return (
            <section
              key={column.key}
              aria-label={column.label}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(column.key);
              }}
              onDragLeave={() => setOver((c) => (c === column.key ? null : c))}
              onDrop={(event) => drop(column, event)}
              className={cn(
                "flex flex-col gap-2 rounded-xl bg-fill-subtle p-2 ring-1 ring-inset ring-edge transition-colors md:min-h-40",
                column.key !== phoneColumn && "max-md:hidden",
                over === column.key && "bg-fill-hover ring-foreground/20",
              )}
            >
              <header className="flex items-center justify-between px-1.5 pt-1 text-[13px] font-semibold max-md:hidden">
                <span>{column.label} <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span></span>
              </header>
              {items.length === 0 && quick?.column !== column.key ? (
                <p className="py-4 text-center text-xs text-muted-foreground">{column.hint}</p>
              ) : null}
              {items.map(card)}
              {quick?.column === column.key ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addQuick(column.drop);
                  }}
                  className="flex flex-col gap-1.5"
                >
                  <input
                    autoFocus
                    value={quick.title}
                    maxLength={200}
                    onChange={(e) => setQuick({ column: column.key, title: e.target.value })}
                    onKeyDown={(e) => e.key === "Escape" && setQuick(null)}
                    onBlur={() => !quick.title.trim() && setQuick(null)}
                    placeholder="What needs doing? Enter to add"
                    aria-label={`New task in ${column.label}`}
                    className="h-9 rounded-lg bg-card px-3 text-sm ring-1 ring-inset ring-line-strong outline-none placeholder:text-muted-foreground focus:ring-ring/50"
                  />
                </form>
              ) : (
                <button type="button" onClick={() => setQuick({ column: column.key, title: "" })} className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:bg-fill-hover hover:text-foreground">
                  <Plus className="size-3.5" />
                  Add
                </button>
              )}
            </section>
          );
        })}
      </div>

      {live.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {plannedCount
            ? `The plans make ${plannedCount} for ${monthLabel(period)}. They're made on the 1st, or now with "Make from the plans".`
            : "Nothing planned this month. Add a task, or plan what each service delivers below."}
        </p>
      ) : null}

      <NewTaskDialog
        key={creating ? "open" : "closed"}
        open={creating !== null}
        onOpenChange={(o) => (o ? null : setCreating(null))}
        data={compose}
        viewerId={viewerId}
        today={today}
        client={{
          id: clientId,
          name: clientName,
          services: services.filter((s) => s.status !== "ended").map((s) => ({ id: s.id, name: s.name })),
          period,
          stage: creating?.stage ?? "todo",
          serviceId: serviceFilter !== "all" && serviceFilter !== "none" ? serviceFilter : undefined,
        }}
        onCreated={(ids) => {
          if (ids.length === 1) setOpenTask(ids[0]);
        }}
      />
      {openTask ? (
        <TaskWindow
          key={openTask}
          taskId={openTask}
          preview={null}
          today={today}
          viewerId={viewerId}
          people={people.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar }))}
          boards={boards}
          onClose={() => {
            setOpenTask(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
