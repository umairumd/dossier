import type { ReactNode } from "react";
import {
  BookOpenCheck,
  Briefcase,
  CalendarDays,
  Check,
  CircleDot,
  FileSignature,
  FileText,
  Flag,
  KeyRound,
  Layers,
  Link2,
  ListChecks,
  MessageSquare,
  Palette,
  PenLine,
  Pin,
  Receipt,
  Send,
  SquareCheckBig,
  Star,
  TriangleAlert,
  Upload,
  UserRound,
  Users,
} from "lucide-react";
import type { FieldChange } from "@/lib/clients/events";
import { DISCIPLINE_LABEL, type RuleAudience } from "@/lib/clients/disciplines";
import { CHANNEL_PLATFORMS, DELIVERABLE_STAGES, NOTE_KINDS, type NoteKind, type TimelineEvent } from "@/lib/clients/model";

// How each kind of timeline event reads: an icon, one line, and details
// under it. Kept here so the Overview card and the Activity tab say the
// same thing.

export interface Described {
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  href?: string;
  /** Tints the icon (a note's kind, a milestone). */
  tone?: "ok" | "warn" | "info" | "danger" | "neutral";
}

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

function stageLabel(value: unknown): string {
  return DELIVERABLE_STAGES.find((s) => s.key === value)?.label ?? String(value ?? "");
}

function periodLabel(value: unknown): string {
  const period = str(value);
  if (!period) return "";
  if (period === "once") return "one-off";
  return new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function noteKindLabel(kind: NoteKind): string {
  return NOTE_KINDS.find((k) => k.key === kind)?.label ?? "Update";
}

export const NOTE_TONE: Record<NoteKind, Described["tone"]> = {
  general: "neutral",
  meeting: "info",
  feedback: "warn",
  strategy: "info",
  branding: "info",
  scope: "danger",
};

/** "Colour: #00539B → #00539C" lines. */
export function Changes({ changes }: { changes: FieldChange[] }) {
  if (!changes.length) return null;
  return (
    <div className="mt-2 divide-y divide-edge overflow-hidden rounded-lg text-[13px] ring-1 ring-inset ring-edge">
      {changes.slice(0, 8).map((c, i) => (
        <div key={`${c.field}-${i}`} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3 px-3 py-1.5">
          <span className="truncate text-muted-foreground">{c.field}</span>
          <span className="min-w-0 break-words">
            {c.before ? <span className="text-muted-foreground line-through decoration-danger/60">{c.before}</span> : null}
            {c.before && c.after ? <span className="px-1.5 text-muted-foreground">→</span> : null}
            {c.after ? <span className="text-ok">{c.after}</span> : <span className="text-muted-foreground">removed</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function List({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-1.5 flex flex-col gap-0.5 text-[13px] text-muted-foreground">
      {items.slice(0, 8).map((item, i) => (
        <li key={i} className="truncate">{item}</li>
      ))}
    </ul>
  );
}

function crewLines(data: Record<string, unknown>): string[] {
  const people = data.people as { added?: { name: string; role: string; discipline: string | null; vault: boolean; invoices: boolean }[]; changed?: { name: string; role: string; discipline: string | null; vault: boolean; invoices: boolean }[]; removed?: { name: string }[] } | undefined;
  const seat = (p: { role: string; discipline: string | null; vault: boolean; invoices: boolean }) =>
    [p.role === "lead" ? "Lead" : "Member", p.discipline ? DISCIPLINE_LABEL[p.discipline as RuleAudience] : null, p.vault ? "Vault" : null, p.invoices ? "Invoices" : null].filter(Boolean).join(" · ");
  if (!people) {
    const count = (key: string) => (Array.isArray(data[key]) ? (data[key] as unknown[]).length : 0);
    return [count("added") ? `${count("added")} added` : "", count("changed") ? `${count("changed")} changed` : "", count("removed") ? `${count("removed")} removed` : ""].filter(Boolean);
  }
  return [
    ...(people.added ?? []).map((p) => `Added ${p.name} · ${seat(p)}`),
    ...(people.changed ?? []).map((p) => `${p.name} now ${seat(p)}`),
    ...(people.removed ?? []).map((p) => `Removed ${p.name}`),
  ];
}

const ICON = "size-4";

export function describeEvent(event: TimelineEvent, who: string): Described {
  const d = event.data;
  const changes = Array.isArray(d.changes) && typeof (d.changes as unknown[])[0] === "object" ? (d.changes as FieldChange[]) : [];
  const lines = Array.isArray(d.changes) && typeof (d.changes as unknown[])[0] === "string" ? (d.changes as string[]) : [];
  switch (event.type) {
    case "client.created":
      return { icon: <Star className={ICON} />, title: <>Client added to Dossier</>, detail: [str(d.status)?.replace(/^./, (c) => c.toUpperCase()), str(d.currency)].filter(Boolean).join(" · ") || undefined, tone: "ok" };
    case "client.edited": {
      const fields = Array.isArray(d.fields) ? (d.fields as FieldChange[]) : [];
      return { icon: <PenLine className={ICON} />, title: <><b>{who}</b> edited the client details</>, detail: <Changes changes={fields} /> };
    }
    case "client.status":
      return { icon: <Flag className={ICON} />, title: <>Status changed to <b className="capitalize">{str(d.status) ?? "—"}</b></>, detail: <>by {who}</> };
    case "crew.changed":
      return { icon: <Users className={ICON} />, title: <><b>{who}</b> changed the crew</>, detail: <List items={crewLines(d)} /> };
    case "briefing.read":
      return { icon: <BookOpenCheck className={ICON} />, title: <><b>{who}</b> read the briefing</> };
    case "section.saved":
      return { icon: <FileText className={ICON} />, title: <><b>{who}</b> edited <b>{str(d.title) ?? "the profile"}</b></> };
    case "brand.saved":
    case "brand.restored": {
      const colors = Array.isArray(d.colors) ? (d.colors as string[]) : [];
      return {
        icon: <Palette className={ICON} />,
        title: event.type === "brand.restored" ? <><b>{who}</b> restored version {num(d.from) ?? ""} of the brand kit</> : <><b>{who}</b> updated the brand kit</>,
        detail: (
          <>
            <List items={lines} />
            {colors.length ? (
              <span className="mt-1.5 flex gap-1">
                {colors.map((hex) => (
                  <span key={hex} className="size-4 rounded ring-1 ring-inset ring-line-strong" style={{ background: hex }} title={hex} />
                ))}
              </span>
            ) : null}
          </>
        ),
      };
    }
    case "rule.added":
    case "rule.edited":
    case "rule.removed": {
      const discipline = str(d.discipline) as RuleAudience | null;
      const verb = event.type === "rule.added" ? "added a rule" : event.type === "rule.edited" ? "edited a rule" : "removed a rule";
      return {
        icon: <Pin className={ICON} />,
        title: <><b>{who}</b> {verb}{discipline && discipline !== "everyone" ? ` for ${DISCIPLINE_LABEL[discipline]}` : ""}</>,
        detail: (
          <>
            {str(d.body) ? <p className="mt-1 text-[13px] text-muted-foreground">“{str(d.body)}”</p> : null}
            <Changes changes={changes.filter((c) => c.field !== "Rule")} />
          </>
        ),
        tone: event.type === "rule.added" ? "info" : undefined,
      };
    }
    case "contact.added":
    case "contact.edited":
    case "contact.removed": {
      const verb = event.type === "contact.added" ? "added the contact" : event.type === "contact.edited" ? "edited the contact" : "removed the contact";
      return { icon: <UserRound className={ICON} />, title: <><b>{who}</b> {verb} <b>{str(d.name) ?? ""}</b></>, detail: event.type === "contact.added" ? (str(d.role) ?? undefined) : <Changes changes={changes} /> };
    }
    case "channel.added":
    case "channel.edited":
    case "channel.removed": {
      const platform = CHANNEL_PLATFORMS.find((p) => p.key === d.platform)?.label ?? "a channel";
      const verb = event.type === "channel.added" ? "added" : event.type === "channel.edited" ? "edited" : "removed";
      return { icon: <Link2 className={ICON} />, title: <><b>{who}</b> {verb} {platform}{str(d.handle) ? ` @${String(d.handle).replace(/^@/, "")}` : ""}</>, detail: <Changes changes={changes} /> };
    }
    case "files.added":
    case "files.removed": {
      const names = Array.isArray(d.names) ? (d.names as string[]) : [];
      const count = num(d.count) ?? names.length;
      return { icon: <Upload className={ICON} />, title: <><b>{who}</b> {event.type === "files.added" ? `added ${count === 1 ? "a file" : `${count} files`}` : "removed a file"}</>, detail: <List items={names} /> };
    }
    case "service.added":
    case "service.edited":
    case "service.removed": {
      const verb = event.type === "service.added" ? "added the service" : event.type === "service.edited" ? "edited the service" : "removed the service";
      return { icon: <Briefcase className={ICON} />, title: <><b>{who}</b> {verb} <b>{str(d.name) ?? ""}</b></>, detail: <Changes changes={changes} /> };
    }
    case "plan.saved":
    case "plan.removed":
      return {
        icon: <Layers className={ICON} />,
        title: event.type === "plan.saved"
          ? <><b>{who}</b> {d.created ? "planned" : "changed the plan for"} <b>{str(d.title) ?? "deliverables"}</b>{num(d.quantity) ? ` · ${num(d.quantity)} ${d.cadence === "weekly" ? "a week" : d.cadence === "one_off" ? "once" : "a month"}` : ""}</>
          : <><b>{who}</b> removed the plan for <b>{str(d.title) ?? "deliverables"}</b></>,
      };
    case "deliverables.created": {
      const count = num(d.count) ?? 0;
      return {
        icon: <ListChecks className={ICON} />,
        title: str(d.title) ? <><b>{who}</b> added <b>{str(d.title)}</b></> : <>{count} deliverable{count === 1 ? "" : "s"} made for {periodLabel(d.period)}</>,
        detail: event.actor ? undefined : "From the plans, by Dossier",
      };
    }
    case "deliverable.stage":
    case "deliverable.approved":
    case "deliverable.delivered":
      return {
        icon: event.type === "deliverable.approved" ? <Check className={ICON} /> : event.type === "deliverable.delivered" ? <SquareCheckBig className={ICON} /> : <CircleDot className={ICON} />,
        title: <><b>{str(d.title) ?? "A deliverable"}</b> moved to {stageLabel(d.to)}</>,
        detail: <>by {who}{d.to === "changes" ? " · counts as a revision round" : ""}</>,
        href: event.entityId ? `/tasks?task=${event.entityId}` : undefined,
        tone: event.type === "deliverable.approved" ? "ok" : d.to === "changes" ? "warn" : undefined,
      };
    case "feedback.added":
      return { icon: <MessageSquare className={ICON} />, title: <><b>{who}</b> added feedback</>, detail: str(d.health) ? <>Health: <span className="capitalize">{String(d.health).replace("_", " ")}</span></> : undefined };
    case "document.created":
    case "document.sent":
    case "document.accepted":
    case "document.declined": {
      const kind = str(d.kind) ?? "Proposal";
      const verb = { "document.created": "drafted", "document.sent": "sent", "document.accepted": "accepted", "document.declined": "declined" }[event.type];
      return {
        icon: event.type === "document.sent" ? <Send className={ICON} /> : <FileSignature className={ICON} />,
        title: event.type === "document.accepted" || event.type === "document.declined"
          ? <>{kind} <b>“{str(d.title) ?? ""}”</b> {verb}</>
          : <><b>{who}</b> {verb} the {kind.toLowerCase()} <b>“{str(d.title) ?? ""}”</b></>,
        detail: str(d.to) ? <>to {str(d.to)}</> : undefined,
        href: event.entityId ? `/documents/${event.entityId}` : undefined,
        tone: event.type === "document.accepted" ? "ok" : event.type === "document.declined" ? "danger" : undefined,
      };
    }
    case "invoice.created":
    case "invoice.sent":
    case "invoice.paid":
    case "invoice.void": {
      const verb = { "invoice.created": "drafted", "invoice.sent": "sent", "invoice.paid": "paid", "invoice.void": "voided" }[event.type];
      return {
        icon: <Receipt className={ICON} />,
        title: <>Invoice <b>{str(d.number) ?? ""}</b> {verb}</>,
        detail: [str(d.total), event.type === "invoice.paid" ? `marked by ${who}` : `by ${who}`].filter(Boolean).join(" · "),
        href: event.entityId ? `/invoices/${event.entityId}` : undefined,
        tone: event.type === "invoice.paid" ? "ok" : undefined,
      };
    }
    case "vault.revealed":
      return { icon: <KeyRound className={ICON} />, title: <><b>{who}</b> revealed the login <b>{str(d.label) ?? ""}</b></>, tone: "warn" };
    case "vault.changed":
      return { icon: <KeyRound className={ICON} />, title: <><b>{who}</b> {str(d.action) ?? "changed"} the login <b>{str(d.label) ?? ""}</b></> };
    case "note.posted":
      return { icon: <MessageSquare className={ICON} />, title: <><b>{who}</b> posted</> };
    default:
      return { icon: <CalendarDays className={ICON} />, title: <>{who}</> };
  }
}

export const KIND_FILTERS: { key: string; label: string }[] = [
  { key: "note", label: "Updates" },
  { key: "work", label: "Work" },
  { key: "money", label: "Money" },
  { key: "docs", label: "Proposals" },
  { key: "brand", label: "Brand & rules" },
  { key: "client", label: "Client" },
  { key: "crew", label: "Crew" },
];

export const WARNING_ICON = <TriangleAlert className={ICON} />;
