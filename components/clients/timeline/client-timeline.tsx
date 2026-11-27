"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Loader2, MoreHorizontal, Paperclip, Pin, PinOff, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { getFileLink } from "@/lib/actions/files";
import { deleteClientNote, editClientNote, fetchClientTimeline, pinClientNote, saveNoteAsRule } from "@/lib/actions/clients/timeline";
import { DISCIPLINE_LABEL, RULE_AUDIENCES, type RuleAudience } from "@/lib/clients/disciplines";
import type { ClientEventKind, ClientEventType } from "@/lib/clients/events";
import type { TimelineEvent, TimelineFilter, TimelinePage, TimelinePerson } from "@/lib/clients/model";
import { cn } from "@/lib/utils";
import { describeEvent, KIND_FILTERS, NOTE_TONE, noteKindLabel, type Described } from "./describe";
import { NoteComposer } from "./note-composer";

// The client's timeline, AgencyOS style: day groups, an icon per kind,
// milestones marked, repeated edits folded into one row, filters by kind,
// person and date, and "Load older" for as far back as it goes.

/** Edits of the same thing by the same person within an hour show as one row. */
const FOLDABLE: ReadonlySet<ClientEventType> = new Set(["brand.saved", "section.saved", "contact.added", "contact.edited", "channel.added", "channel.edited", "rule.added", "rule.edited", "service.added", "service.edited", "plan.saved", "client.edited", "deliverable.stage", "files.added"]);
const FOLD_WINDOW = 60 * 60 * 1000;

type Row = { event: TimelineEvent; folded: TimelineEvent[] };

function fold(events: TimelineEvent[]): Row[] {
  const rows: Row[] = [];
  for (const event of events) {
    const last = rows[rows.length - 1];
    if (
      last &&
      FOLDABLE.has(event.type) &&
      last.event.type === event.type &&
      last.event.actor?.id === event.actor?.id &&
      (event.type !== "section.saved" || last.event.data.title === event.data.title) &&
      Date.parse(last.event.createdAt) - Date.parse(event.createdAt) < FOLD_WINDOW
    ) {
      last.folded.push(event);
    } else {
      rows.push({ event, folded: [] });
    }
  }
  return rows;
}

function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function dayLabel(key: string, todayKey: string): string {
  const diff = Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${key}T00:00:00Z`)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const date = new Date(`${key}T00:00:00Z`);
  return date.toLocaleDateString("en-GB", { weekday: diff < 7 ? "long" : undefined, day: "numeric", month: "long", year: key.slice(0, 4) === todayKey.slice(0, 4) ? undefined : "numeric", timeZone: "UTC" });
}

function time(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone });
}

const TONE: Record<NonNullable<Described["tone"]>, string> = {
  ok: "text-ok ring-ok/40",
  warn: "text-warn ring-warn/40",
  info: "text-info ring-info/40",
  danger: "text-danger ring-danger/40",
  neutral: "text-muted-foreground ring-edge",
};

/** The text of an update, with @mentions of real people highlighted. */
function NoteBody({ body, mentions }: { body: string; mentions: TimelinePerson[] }) {
  const parts = useMemo(() => {
    const names = mentions.map((m) => m.name).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!names.length) return [body];
    const pattern = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
    return body.split(pattern);
  }, [body, mentions]);
  return (
    <p className="text-sm break-words whitespace-pre-wrap">
      {parts.map((part, i) => (part.startsWith("@") && mentions.some((m) => `@${m.name}` === part) ? <span key={i} className="font-medium text-info">{part}</span> : <span key={i}>{part}</span>))}
    </p>
  );
}

function EventRow({
  row,
  clientId,
  me,
  leader,
  timeZone,
  compact,
  onChanged,
}: {
  row: Row;
  clientId: string;
  me: TimelinePerson;
  leader: boolean;
  timeZone: string;
  compact: boolean;
  onChanged: () => void;
}) {
  const { event, folded } = row;
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(event.note?.body ?? "");
  const [ruleOpen, setRuleOpen] = useState(false);
  const [rule, setRule] = useState({ body: "", discipline: "everyone" as RuleAudience, pinned: true });
  const [pending, startTransition] = useTransition();
  const who = event.actor?.name ?? event.actorName ?? "Dossier";
  const described = describeEvent(event, who);
  const note = event.note;
  const tone = note ? NOTE_TONE[note.kind] : event.importance === "milestone" ? "ok" : described.tone;
  const mine = note && event.actor?.id === me.id;

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error ?? "Couldn't do that.");
      else {
        toast.success(done);
        onChanged();
      }
    });

  const openFile = async (fileId: string) => {
    const link = await getFileLink(fileId, "view");
    if (link.ok) window.open(link.url, "_blank", "noopener");
    else toast.error(link.error);
  };

  const first = folded.length ? folded[folded.length - 1] : null;

  return (
    <li id={`event-${event.id}`} className="relative flex gap-3 py-3 pr-1 pl-0 before:absolute before:top-0 before:bottom-0 before:left-[15px] before:w-px before:bg-edge first:before:top-5 last:before:bottom-auto last:before:h-5">
      <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-lg bg-card ring-1 ring-inset", TONE[tone ?? "neutral"])} aria-hidden>
        {note ? described.icon : described.icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {event.actor ? <MemberAvatar userId={event.actor.id} name={event.actor.name} avatar={event.actor.avatar} size="xs" /> : null}
          <span className="min-w-0 text-sm [&_b]:font-medium">{note ? <b>{who}</b> : described.title}</span>
          {note ? <span className="rounded-full bg-fill-subtle px-2 text-[11px] leading-5 text-muted-foreground ring-1 ring-inset ring-edge">{noteKindLabel(note.kind)}</span> : null}
          {note?.pinned ? <Pin className="size-3.5 text-info" aria-label="Pinned" /> : null}
          {event.importance === "milestone" ? <span className="rounded-full bg-ok/12 px-2 text-[11px] leading-5 font-medium text-ok ring-1 ring-inset ring-ok/30">Milestone</span> : null}
          {folded.length ? (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground" aria-expanded={expanded}>
              {folded.length + 1} times {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            </button>
          ) : null}
        </div>

        {note ? (
          <div className="mt-2 rounded-xl bg-fill-subtle px-3.5 py-3 ring-1 ring-inset ring-edge">
            {editing ? (
              <div className="flex flex-col gap-2">
                <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} maxLength={5000} aria-label="Edit the update" />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>Cancel</Button>
                  <Button size="sm" disabled={pending || !draft.trim()} onClick={() => run(async () => { const r = await editClientNote(clientId, note.id, draft); if (r.ok) setEditing(false); return r; }, "Update saved.")}>Save</Button>
                </div>
              </div>
            ) : (
              <NoteBody body={note.body} mentions={note.mentions} />
            )}
            {note.files.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {note.files.map((file) => (
                  <button key={file.id} type="button" onClick={() => void openFile(file.id)} className="flex h-7 max-w-56 items-center gap-1.5 rounded-md bg-card px-2 text-xs ring-1 ring-inset ring-edge hover:bg-fill-hover">
                    <Paperclip className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{file.name}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : described.detail ? (
          <div className="mt-0.5 text-[13px] text-muted-foreground">{described.detail}</div>
        ) : null}

        {note?.ruleId ? <p className="mt-1.5 flex items-center gap-1.5 text-xs text-info"><Pin className="size-3" aria-hidden />Saved as a rule</p> : null}

        {expanded && folded.length ? (
          <ul className="mt-2 flex flex-col gap-2 border-l border-line-strong pl-3">
            {folded.map((f) => {
              const d = describeEvent(f, who);
              return (
                <li key={f.id} className="text-[13px] text-muted-foreground">
                  <span className="tabular-nums">{time(f.createdAt, timeZone)}</span>
                  {d.detail ? <div className="text-muted-foreground">{d.detail}</div> : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="tabular-nums">{first ? `${time(first.createdAt, timeZone)} – ${time(event.createdAt, timeZone)}` : time(event.createdAt, timeZone)}</span>
          {note?.editedAt ? <span>· edited</span> : null}
          {described.href ? (
            <Link href={described.href} className="underline-offset-4 hover:text-foreground hover:underline">
              Open
            </Link>
          ) : null}
        </div>
      </div>

      {note && !compact ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Update actions" title="More" className="shrink-0 text-muted-foreground">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => run(() => pinClientNote(clientId, note.id, !note.pinned), note.pinned ? "Unpinned." : "Pinned to the Overview.")}>
              {note.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              {note.pinned ? "Unpin" : "Pin to Overview"}
            </DropdownMenuItem>
            {!note.ruleId ? (
              <DropdownMenuItem onSelect={() => { setRule({ body: note.body.slice(0, 500), discipline: "everyone", pinned: true }); setRuleOpen(true); }}>
                <Pin className="size-4" />
                Save as a rule…
              </DropdownMenuItem>
            ) : null}
            {mine || leader ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setDraft(note.body); setEditing(true); }}>Edit</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => run(() => deleteClientNote(clientId, note.id), "Update deleted.")}>Delete</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {note ? (
        <Dialog open={ruleOpen} onOpenChange={setRuleOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Save as a rule</DialogTitle>
              <DialogDescription>Rules are what everyone should know before working on this client. Keep it to one clear line.</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Field label="Rule" htmlFor={`rule-${note.id}`} required>
                <Textarea id={`rule-${note.id}`} value={rule.body} rows={3} maxLength={500} onChange={(e) => setRule({ ...rule, body: e.target.value })} />
              </Field>
              <Field label="For" htmlFor={`rule-for-${note.id}`} hint="People with this discipline on the crew are notified.">
                <Select value={rule.discipline} onValueChange={(v) => setRule({ ...rule, discipline: v as RuleAudience })}>
                  <SelectTrigger id={`rule-for-${note.id}`} className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RULE_AUDIENCES.map((a) => <SelectItem key={a} value={a}>{DISCIPLINE_LABEL[a]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <label className="flex items-center justify-between gap-3 text-sm">
                Pin it to every briefing
                <Switch checked={rule.pinned} onCheckedChange={(v) => setRule({ ...rule, pinned: v === true })} aria-label="Pin" />
              </label>
            </DialogBody>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRuleOpen(false)} disabled={pending}>Cancel</Button>
              <Button disabled={pending || !rule.body.trim()} onClick={() => run(async () => { const r = await saveNoteAsRule(clientId, note.id, rule); if (r.ok) setRuleOpen(false); return r; }, "Rule saved.")}>Save rule</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </li>
  );
}

export function ClientTimeline({
  clientId,
  initial,
  me,
  audience,
  actors = [],
  leader,
  timeZone,
  todayKey,
  canSeeMoney,
  canSeeSystem,
  compact = false,
  emptyText = "Nothing has happened on this client yet.",
}: {
  clientId: string;
  initial: TimelinePage;
  me: TimelinePerson;
  audience: TimelinePerson[];
  actors?: TimelinePerson[];
  leader: boolean;
  timeZone: string;
  todayKey: string;
  canSeeMoney: boolean;
  canSeeSystem: boolean;
  /** The Overview card: no filters, no "Load older". */
  compact?: boolean;
  emptyText?: string;
}) {
  const router = useRouter();
  const [page, setPage] = useState(initial);
  const [filter, setFilter] = useState<TimelineFilter>({});
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  // A refresh from the server (after posting, or another tab) brings a new
  // first page; it replaces the list unless filters are on.
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    if (!filter.kinds?.length && !filter.milestonesOnly && !filter.actorId && !filter.from && !filter.to) setPage(initial);
  }

  const load = async (next: TimelineFilter, cursor: string | null) => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const result = await fetchClientTimeline(clientId, next, cursor);
      if (id !== requestId.current) return;
      setPage((current) => (cursor ? { events: [...current.events, ...result.events], cursor: result.cursor } : result));
    } catch {
      toast.error("Couldn't load the timeline.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const apply = (next: TimelineFilter) => {
    setFilter(next);
    void load(next, null);
  };

  const refresh = () => {
    router.refresh();
    void load(filter, null);
  };

  const rows = useMemo(() => fold(page.events), [page.events]);
  const groups = useMemo(() => {
    const out: { key: string; rows: Row[] }[] = [];
    for (const row of rows) {
      const key = dayKey(row.event.createdAt, timeZone);
      const last = out[out.length - 1];
      if (last && last.key === key) last.rows.push(row);
      else out.push({ key, rows: [row] });
    }
    return out;
  }, [rows, timeZone]);

  const kinds = filter.kinds ?? [];
  const toggleKind = (kind: ClientEventKind) => apply({ ...filter, kinds: kinds.includes(kind) ? kinds.filter((k) => k !== kind) : [...kinds, kind] });
  const filtered = Boolean(kinds.length || filter.milestonesOnly || filter.actorId || filter.from || filter.to);
  const chip = (active: boolean) =>
    cn("h-7 shrink-0 rounded-full px-2.5 text-xs ring-1 ring-inset transition-colors", active ? "bg-fill-active text-foreground ring-line-strong" : "text-muted-foreground ring-edge hover:text-foreground");

  return (
    <div className="flex flex-col gap-3">
      {!compact ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={chip(!kinds.length && !filter.milestonesOnly)} onClick={() => apply({ ...filter, kinds: [], milestonesOnly: false })}>All</button>
          {KIND_FILTERS.filter((k) => canSeeMoney || k.key !== "money").map((k) => (
            <button key={k.key} type="button" className={chip(kinds.includes(k.key as ClientEventKind))} aria-pressed={kinds.includes(k.key as ClientEventKind)} onClick={() => toggleKind(k.key as ClientEventKind)}>
              {k.label}
            </button>
          ))}
          {canSeeSystem ? (
            <button type="button" className={chip(kinds.includes("system"))} aria-pressed={kinds.includes("system")} onClick={() => toggleKind("system")}>System</button>
          ) : null}
          <button type="button" className={chip(Boolean(filter.milestonesOnly))} aria-pressed={Boolean(filter.milestonesOnly)} onClick={() => apply({ ...filter, milestonesOnly: !filter.milestonesOnly })}>Milestones</button>
          <span className="flex-1" />
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className={cn((filter.actorId || filter.from || filter.to) && "ring-1 ring-line-strong")}>
                <SlidersHorizontal data-icon="inline-start" />
                Person · Date
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 flex-col gap-3">
              <Field label="Person" htmlFor={`tl-person-${clientId}`}>
                <Select value={filter.actorId ?? "all"} onValueChange={(v) => apply({ ...filter, actorId: v === "all" ? null : v })}>
                  <SelectTrigger id={`tl-person-${clientId}`} className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Everyone</SelectItem>
                    {actors.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="From" htmlFor={`tl-from-${clientId}`}>
                  <Input id={`tl-from-${clientId}`} type="date" value={filter.from ?? ""} max={filter.to ?? undefined} onChange={(e) => apply({ ...filter, from: e.target.value || null })} />
                </Field>
                <Field label="To" htmlFor={`tl-to-${clientId}`}>
                  <Input id={`tl-to-${clientId}`} type="date" value={filter.to ?? ""} min={filter.from ?? undefined} onChange={(e) => apply({ ...filter, to: e.target.value || null })} />
                </Field>
              </div>
              {filtered ? <Button variant="ghost" size="sm" onClick={() => apply({})}>Clear filters</Button> : null}
            </PopoverContent>
          </Popover>
        </div>
      ) : null}

      {!compact ? <NoteComposer clientId={clientId} me={me} audience={audience} onPosted={() => void load(filter, null)} placeholder="What happened? @mention the crew, attach files…" /> : null}

      {groups.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{loading ? "Loading…" : filtered ? "Nothing matches these filters." : emptyText}</p>
      ) : (
        <div className={cn("flex flex-col transition-opacity", loading && "opacity-60")}>
          {groups.map((group) => (
            <section key={group.key} aria-label={dayLabel(group.key, todayKey)}>
              <h3 className="pt-3 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{dayLabel(group.key, todayKey)}</h3>
              <ul className="flex flex-col">
                {group.rows.map((row) => (
                  <EventRow key={row.event.id} row={row} clientId={clientId} me={me} leader={leader} timeZone={timeZone} compact={compact} onChanged={refresh} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {!compact && page.cursor ? (
        <div className="flex justify-center pt-1">
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void load(filter, page.cursor)}>
            {loading ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}
            Load older
          </Button>
        </div>
      ) : null}
    </div>
  );
}
