import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronRight, Pin } from "lucide-react";
import { BriefingCard, type BriefingSections } from "@/components/clients/overview/briefing-card";
import { ClientTimeline } from "@/components/clients/timeline/client-timeline";
import { NoteComposer } from "@/components/clients/timeline/note-composer";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Card, CardContent, CardFooterLink, CardTitleHeader } from "@/components/ui/card";
import { canBill, clientContext, gateClient } from "@/lib/clients/access";
import { guideChecklist } from "@/lib/clients/completeness";
import { formatMoney } from "@/lib/clients/money";
import { DELIVERABLE_STAGES, NOTE_KINDS, type Deliverable } from "@/lib/clients/model";
import { SECTION_BY_KEY } from "@/lib/clients/sections";
import { HEALTH } from "@/lib/clients/types";
import { formatDate, todayInTimezone } from "@/lib/helpers/dates";
import { getClient, getClientFeedback, getClientSections } from "@/lib/supabase/queries/clients/clients";
import { listDocuments } from "@/lib/supabase/queries/clients/documents";
import { listInvoices } from "@/lib/supabase/queries/clients/invoices";
import {
  getBriefingStatus,
  getClientAudience,
  getClientBrand,
  getClientChannels,
  getClientContacts,
  getClientRules,
  getCrewBriefingReads,
  getMyDiscipline,
  getPinnedNotes,
} from "@/lib/supabase/queries/clients/knowledge";
import { loadTimeline } from "@/lib/supabase/queries/clients/timeline";
import { getClientDeliverables, getClientServices } from "@/lib/supabase/queries/clients/work";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { cn } from "@/lib/utils";

export const metadata = { title: "Client" };

type Attention = { key: string; tone: "danger" | "warn" | "info"; title: string; detail: string; href: string; action: string };

const STAGE_PILL: Record<string, string> = {
  todo: "bg-fill-active text-muted-foreground",
  in_progress: "bg-info/12 text-info",
  internal_review: "bg-leave/12 text-leave",
  client_review: "bg-warn/12 text-warn",
  changes: "bg-danger/12 text-danger",
  approved: "bg-ok/12 text-ok",
  delivered: "bg-ok/20 text-ok",
};
const HEALTH_TEXT = { ok: "text-ok", warning: "text-warn", danger: "text-danger" } as const;

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

/** A section's filled fields as label/value lines, for the briefing. */
function facts(sections: { section: string; content: Record<string, unknown> }[], key: string, only?: string[]): { label: string; value: string }[] {
  const definition = SECTION_BY_KEY.get(key);
  const content = sections.find((s) => s.section === key)?.content;
  if (!definition || !content) return [];
  return definition.fields
    .filter((f) => !only || only.includes(f.key))
    .flatMap((f) => {
      const value = content[f.key];
      if (Array.isArray(value)) return value.length ? [{ label: f.label, value: value.map(String).join("\n") }] : [];
      if (typeof value !== "string" || !value.trim()) return [];
      const shown = f.kind === "choice" ? (f.options.find((o) => o.value === value)?.label ?? value) : value;
      return [{ label: f.label, value: shown.length > 400 ? `${shown.slice(0, 397)}…` : shown }];
    });
}

const finished = (d: Deliverable) => d.stage === "approved" || d.stage === "delivered";

/**
 * A client at a glance, feed first: what the crew is saying and doing sits
 * in the wide column; beside it, what needs doing, the briefing (with who
 * has read it), this month's work and the client's numbers.
 */
export default async function ClientOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, ctx, settings] = await Promise.all([getClient(id), clientContext(), getOrganizationSettings()]);
  if (!client || !ctx) notFound();
  const gate = await gateClient(ctx, id);
  if (!gate) notFound();
  const billing = canBill(ctx, id);
  const today = todayInTimezone(settings.timezone);
  const period = today.slice(0, 7);
  const [feedback, sections, invoices, documents, timeline, audience, rules, brand, channels, contacts, status, myDiscipline, reads, deliverables, services, pinned] = await Promise.all([
    getClientFeedback(id),
    getClientSections(id),
    billing ? listInvoices(id) : Promise.resolve([]),
    ctx.documents ? listDocuments(id) : Promise.resolve([]),
    loadTimeline(ctx, gate, { timeZone: settings.timezone, limit: 15 }),
    getClientAudience(id),
    getClientRules(id),
    getClientBrand(id),
    getClientChannels(id),
    getClientContacts(id),
    getBriefingStatus(id),
    getMyDiscipline(id),
    getCrewBriefingReads(id),
    getClientDeliverables(id, period),
    getClientServices(id),
    getPinnedNotes(id),
  ]);
  const base = `/clients/${id}`;
  const me = { id: ctx.me.id, name: ctx.me.full_name ?? "You", avatar: ctx.me.avatar ?? null };

  // Money, in the client's currency.
  const sameCurrency = invoices.filter((i) => i.currency === client.currency);
  const open = sameCurrency.filter((i) => i.status === "sent");
  const overdue = invoices.filter((i) => i.overdue);
  const sum = (list: typeof invoices) => list.reduce((total, i) => total + i.total, 0);
  const paidThisYear = sameCurrency.filter((i) => i.status === "paid" && (i.paidAt ?? i.issueDate).slice(0, 4) === today.slice(0, 4));
  const money = (value: number) => formatMoney(value, client.currency).replace(`${client.currency} `, "").replace(/\.00$/, "");

  // This month's work.
  const monthItems = deliverables.filter((d) => d.period === period || d.period === "once");
  const lateItems = monthItems.filter((d) => d.dueDate && d.dueDate < today && !finished(d));
  const doneCount = monthItems.filter(finished).length;
  const myOpen = monthItems.filter((d) => d.owner?.id === ctx.me.id && !finished(d));
  const activeServices = services.filter((s) => s.status === "active");
  const upNext = [...monthItems.filter((d) => !finished(d))].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")).slice(0, 5);

  // How complete the guide is.
  const checklist = guideChecklist({ base, kit: brand.kit, sections, contacts, channels, rules, services, crew: client.crew });
  const completeCount = checklist.filter((c) => c.done).length;

  // What needs doing, most urgent first.
  const attention: Attention[] = [];
  for (const invoice of overdue.slice(0, 3)) {
    const late = invoice.dueDate ? daysBetween(invoice.dueDate, today) : 0;
    attention.push({ key: `inv-${invoice.id}`, tone: "danger", title: `${invoice.number} is ${late === 1 ? "1 day" : `${late} days`} overdue`, detail: `${formatMoney(invoice.total, invoice.currency)} · due ${invoice.dueDate ? formatDate(invoice.dueDate) : "—"}`, href: `/invoices/${invoice.id}`, action: "Open" });
  }
  if (lateItems.length) {
    attention.push({ key: "late", tone: "danger", title: `${lateItems.length} late`, detail: lateItems.slice(0, 3).map((d) => d.title).join(", "), href: `${base}/work`, action: "Work" });
  }
  const unassigned = monthItems.filter((d) => !d.owner && !finished(d));
  if (unassigned.length) {
    attention.push({ key: "unassigned", tone: "warn", title: `${unassigned.length} with nobody on ${unassigned.length === 1 ? "it" : "them"}`, detail: unassigned.slice(0, 3).map((d) => d.title).join(", "), href: `${base}/work`, action: "Assign" });
  }
  const latest = feedback[0] ?? null;
  if (client.status === "active") {
    if (!latest) attention.push({ key: "feedback", tone: "warn", title: "No feedback yet", detail: "Score the relationship after a check-in.", href: `${base}/activity?view=feedback`, action: "Add" });
    else {
      const since = daysBetween(latest.entryDate, today);
      if (since > 30) attention.push({ key: "feedback", tone: "warn", title: `No feedback in ${since} days`, detail: `Last on ${formatDate(latest.entryDate)}${latest.authorName ? ` by ${latest.authorName}` : ""}.`, href: `${base}/activity?view=feedback`, action: "Add" });
    }
    if (!activeServices.length) attention.push({ key: "services", tone: "info", title: "No active service", detail: "Add what we do and what it delivers each month.", href: `${base}/work`, action: "Add" });
  }
  for (const doc of documents.filter((d) => d.status === "sent").slice(0, 2)) {
    attention.push({ key: `doc-${doc.id}`, tone: "info", title: `“${doc.title}” is waiting for a reply`, detail: doc.kind === "proposal" ? "Proposal sent" : "Agreement sent", href: `/documents/${doc.id}`, action: "Open" });
  }
  const missing = checklist.filter((c) => !c.done && c.key !== "lead");
  if (missing.length >= 3) {
    attention.push({ key: "guide", tone: "info", title: `Guide is ${completeCount} of ${checklist.length}`, detail: `${missing.slice(0, 3).map((c) => c.label).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} missing.`, href: missing[0].href, action: "Fill in" });
  }
  if (!client.crew.some((m) => m.crewRole === "lead")) {
    attention.push({ key: "crew", tone: "info", title: "No lead on the crew", detail: "Star someone in Crew, top right.", href: base, action: "" });
  }
  const tone = { danger: "bg-danger", warn: "bg-warn", info: "bg-info" } as const;

  const briefingSections: BriefingSections = {
    technical: facts(sections, "technical"),
    audience: facts(sections, "audience", ["segments", "pains", "goals", "geography"]),
    content: facts(sections, "content", ["pillars", "avoid"]),
    business: facts(sections, "business", ["about", "industry", "usp"]),
  };
  const readers = client.crew.map((m) => {
    const readAt = reads[m.id];
    return { id: m.id, name: m.full_name, avatar: m.avatar, upToDate: Boolean(readAt && (!status.updatedAt || readAt >= status.updatedAt)) };
  });
  const health = client.healthStatus ? HEALTH[client.healthStatus] : null;

  const feed = (
    <Card className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
      <CardTitleHeader title="What's happening" />
      <CardContent className="flex flex-col gap-3">
        {pinned.length ? (
          <div className="flex flex-col gap-2">
            {pinned.map((n) => (
              <div key={n.id} className="flex gap-2.5 rounded-xl bg-info/6 px-3.5 py-2.5 ring-1 ring-inset ring-info/20">
                <Pin className="mt-0.5 size-3.5 shrink-0 text-info" aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm break-words whitespace-pre-wrap">{n.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {NOTE_KINDS.find((k) => k.key === n.kind)?.label ?? "Update"}
                    {n.authorName ? ` · ${n.authorName}` : ""} · {formatDate(n.createdAt.slice(0, 10))}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : null}
        <NoteComposer clientId={id} me={me} audience={audience} />
        <ClientTimeline
          clientId={id}
          initial={timeline}
          me={me}
          audience={audience}
          leader={ctx.leader}
          timeZone={settings.timezone}
          todayKey={today}
          canSeeMoney={gate.invoices}
          canSeeSystem={gate.vault}
          compact
        />
      </CardContent>
      <CardFooterLink href={`${base}/activity`}>All activity</CardFooterLink>
    </Card>
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
      {/* Side, top: what needs doing and the briefing (first on a phone). */}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
        {attention.length ? (
          <Card>
            <CardTitleHeader title="Needs attention" aside={String(attention.length)} />
            <ul className="flex flex-col divide-y divide-edge border-t border-edge">
              {attention.map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className="flex items-center gap-3 px-5 py-2.5 hover:bg-fill-hover">
                    <span className={cn("size-2 shrink-0 rounded-full", tone[item.tone])} aria-hidden />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[13px] font-medium">{item.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
                    </span>
                    {item.action ? <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <p className="flex items-center gap-2 rounded-xl px-1 text-[13px] text-muted-foreground">
            <Check className="size-4 text-ok" aria-hidden />
            All clear: nothing late, overdue or missing.
          </p>
        )}
        <BriefingCard
          clientId={id}
          initialLens={myDiscipline ?? "everyone"}
          status={status}
          rules={rules}
          kit={brand.kit}
          logoNames={brand.kit.assets.filter((a) => a.kind === "logo").map((a) => a.label ?? brand.files[a.fileId]?.name ?? "Logo")}
          channels={channels}
          sections={briefingSections}
          myDeliverables={myOpen}
          primaryContact={contacts.find((c) => c.isPrimary) ?? null}
          base={base}
          compact
          readers={readers}
        />
      </div>

      {feed}

      {/* Side, bottom: the month's work and the numbers. */}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2">
        <Card>
          <CardTitleHeader title={new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })} aside={monthItems.length ? `${doneCount} of ${monthItems.length} done` : undefined} />
          <CardContent className="flex flex-col gap-2.5">
            {monthItems.length ? (
              <div className="h-1.5 overflow-hidden rounded-full bg-fill-active">
                <div className="h-full rounded-full bg-ok" style={{ width: `${Math.round((doneCount / monthItems.length) * 100)}%` }} />
              </div>
            ) : null}
            {monthItems.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">{activeServices.some((s) => s.plans.length) ? "Not made yet. They're made on the 1st, or now from Work." : "Nothing planned. Add services and plans on Work."}</p>
            ) : upNext.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Everything this month is done.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {upNext.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate">{d.title}</span>
                    <span className={cn("shrink-0 rounded-full px-1.5 text-[11px]", STAGE_PILL[d.stage])}>{DELIVERABLE_STAGES.find((s) => s.key === d.stage)?.short}</span>
                    {d.owner ? (
                      <span title={d.owner.name} className="shrink-0"><MemberAvatar userId={d.owner.id} name={d.owner.name} avatar={d.owner.avatar} size="xs" /></span>
                    ) : (
                      <span className="size-5 shrink-0 rounded-full border border-dashed border-line-strong" title="Nobody on it" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
          <CardFooterLink href={`${base}/work`}>Work board</CardFooterLink>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-3 pt-4">
            <div className="grid grid-cols-2 gap-3">
              <Link href={`${base}/activity?view=feedback`} className="flex flex-col rounded-lg px-1 hover:bg-fill-hover">
                <span className="text-[11px] text-muted-foreground">Health</span>
                {health && client.healthScore != null ? (
                  <span className="flex items-baseline gap-1.5">
                    <span className={cn("text-xl font-semibold tabular-nums", HEALTH_TEXT[health.tone])}>{client.healthScore}</span>
                    <span className="text-xs text-muted-foreground">{health.label}</span>
                  </span>
                ) : (
                  <span className="text-[13px] text-muted-foreground">No feedback yet</span>
                )}
              </Link>
              <Link href={`${base}/guide`} className="flex flex-col rounded-lg px-1 hover:bg-fill-hover">
                <span className="text-[11px] text-muted-foreground">Guide</span>
                <span className="flex items-baseline gap-1">
                  <span className="text-xl font-semibold tabular-nums">{completeCount}</span>
                  <span className="text-xs text-muted-foreground">of {checklist.length}</span>
                </span>
              </Link>
            </div>
            {billing ? (
              <div className="grid grid-cols-3 gap-2 border-t border-edge pt-3">
                {[
                  { label: "Open", value: sum(open), tone: "" },
                  { label: "Overdue", value: sum(overdue.filter((i) => i.currency === client.currency)), tone: overdue.length > 0 ? "text-danger" : "" },
                  { label: `Paid ${today.slice(0, 4)}`, value: sum(paidThisYear), tone: "" },
                ].map((m) => (
                  <div key={m.label} className="min-w-0 px-1">
                    <p className="truncate text-[11px] text-muted-foreground">{m.label}</p>
                    <p className={cn("truncate text-[15px] font-semibold tabular-nums", m.tone)} title={formatMoney(m.value, client.currency)}>{money(m.value)}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
          {billing ? <CardFooterLink href={`${base}/money`}>Money</CardFooterLink> : null}
        </Card>
      </div>
    </div>
  );
}
