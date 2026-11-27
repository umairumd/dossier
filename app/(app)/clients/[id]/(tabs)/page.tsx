import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronRight, KeyRound, MessageSquare, Pin, Receipt } from "lucide-react";
import { BriefingCard, type BriefingSections } from "@/components/clients/overview/briefing-card";
import { ClientTimeline } from "@/components/clients/timeline/client-timeline";
import { NoteComposer } from "@/components/clients/timeline/note-composer";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Card, CardContent, CardFooterLink, CardTitleHeader } from "@/components/ui/card";
import { brandFilled } from "@/lib/clients/brand";
import { canBill, clientContext, gateClient } from "@/lib/clients/access";
import { DISCIPLINE_LABEL } from "@/lib/clients/disciplines";
import { formatMoney } from "@/lib/clients/money";
import { NOTE_KINDS } from "@/lib/clients/model";
import { SECTION_BY_KEY, sectionFilled } from "@/lib/clients/sections";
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

/**
 * A client at a glance, for whoever opens it: what needs doing, the
 * briefing for their discipline, this month's work, what happened lately;
 * the rail has money, the crew (and who has read the briefing), how
 * complete the profile is, and the main contact.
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
    listDocuments(id),
    loadTimeline(ctx, gate, { timeZone: settings.timezone, limit: 8 }),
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

  // This month's work.
  const monthItems = deliverables.filter((d) => d.period === period || d.period === "once");
  const finished = (d: (typeof deliverables)[number]) => d.stage === "approved" || d.stage === "delivered";
  const lateItems = monthItems.filter((d) => d.dueDate && d.dueDate < today && !finished(d));
  const byPlan = new Map<string, { title: string; done: number; total: number }>();
  const planTitle = new Map(services.flatMap((s) => s.plans.map((p) => [p.id, p.title] as const)));
  for (const d of monthItems) {
    const title = (d.planId && planTitle.get(d.planId)) || "Other";
    const line = byPlan.get(title) ?? { title, done: 0, total: 0 };
    line.total += 1;
    if (finished(d)) line.done += 1;
    byPlan.set(title, line);
  }
  const progress = [...byPlan.values()];
  const doneCount = monthItems.filter(finished).length;
  const myOpen = monthItems.filter((d) => d.owner?.id === ctx.me.id && !finished(d));
  const activeServices = services.filter((s) => s.status === "active");

  // How complete the profile is: what a new person on the crew needs.
  const brandState = brandFilled(brand.kit);
  const filledSection = (key: string) => {
    const definition = SECTION_BY_KEY.get(key);
    return Boolean(definition && sectionFilled(definition, sections.find((s) => s.section === key)?.content));
  };
  const checklist = [
    { key: "logo", label: "Logo", done: brandState.logo, href: `${base}/brand` },
    { key: "colors", label: "Colours", done: brandState.colors, href: `${base}/brand` },
    { key: "fonts", label: "Fonts", done: brandState.fonts, href: `${base}/brand` },
    { key: "voice", label: "Voice and tone", done: brandState.voice, href: `${base}/brand` },
    { key: "business", label: "The business", done: filledSection("business"), href: `${base}/profile#business` },
    { key: "audience", label: "Audience", done: filledSection("audience"), href: `${base}/profile#audience` },
    { key: "contact", label: "Main contact", done: contacts.some((c) => c.isPrimary), href: `${base}/profile` },
    { key: "channels", label: "Channels", done: channels.length > 0, href: `${base}/profile` },
    { key: "rules", label: "Rules", done: rules.length > 0, href: `${base}/profile` },
    { key: "work", label: "Service with a plan", done: activeServices.some((s) => s.plans.some((p) => p.active)), href: `${base}/work` },
    { key: "lead", label: "Crew lead", done: client.crew.some((m) => m.crewRole === "lead"), href: base },
  ];
  const completeCount = checklist.filter((c) => c.done).length;

  // What needs doing, most urgent first.
  const attention: Attention[] = [];
  for (const invoice of overdue.slice(0, 3)) {
    const late = invoice.dueDate ? daysBetween(invoice.dueDate, today) : 0;
    attention.push({ key: `inv-${invoice.id}`, tone: "danger", title: `${invoice.number} is ${late === 1 ? "1 day" : `${late} days`} overdue`, detail: `${formatMoney(invoice.total, invoice.currency)} · due ${invoice.dueDate ? formatDate(invoice.dueDate) : "—"}`, href: `/invoices/${invoice.id}`, action: "Open invoice" });
  }
  if (lateItems.length) {
    attention.push({ key: "late", tone: "danger", title: `${lateItems.length} deliverable${lateItems.length === 1 ? " is" : "s are"} late`, detail: lateItems.slice(0, 3).map((d) => d.title).join(", "), href: `${base}/work`, action: "Open work" });
  }
  const latest = feedback[0] ?? null;
  if (client.status === "active") {
    if (!latest) attention.push({ key: "feedback", tone: "warn", title: "No feedback yet", detail: "Score the relationship after a check-in; health follows from it.", href: `${base}/feedback`, action: "Add feedback" });
    else {
      const since = daysBetween(latest.entryDate, today);
      if (since > 30) attention.push({ key: "feedback", tone: "warn", title: `No feedback in ${since} days`, detail: `Last on ${formatDate(latest.entryDate)}${latest.authorName ? ` by ${latest.authorName}` : ""}.`, href: `${base}/feedback`, action: "Add feedback" });
    }
    if (!activeServices.length) attention.push({ key: "services", tone: "info", title: "No active service", detail: "Add what we do for this client and what it delivers each month.", href: `${base}/work`, action: "Add a service" });
  }
  for (const doc of documents.filter((d) => d.status === "sent").slice(0, 2)) {
    attention.push({ key: `doc-${doc.id}`, tone: "info", title: `“${doc.title}” is waiting for a reply`, detail: doc.kind === "proposal" ? "Proposal sent" : "Agreement sent", href: `/documents/${doc.id}`, action: "Open" });
  }
  const missing = checklist.filter((c) => !c.done && c.key !== "lead");
  if (missing.length >= 3) {
    attention.push({ key: "profile", tone: "info", title: `Profile is ${completeCount} of ${checklist.length}`, detail: `${missing.slice(0, 3).map((c) => c.label).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} missing.`, href: missing[0].href, action: "Fill in" });
  }
  if (!client.crew.some((m) => m.crewRole === "lead")) {
    attention.push({ key: "crew", tone: "info", title: "No lead on the crew", detail: "Put the client's main person on the crew as Lead (Crew, top right).", href: base, action: "" });
  }
  const tone = { danger: "bg-danger", warn: "bg-warn", info: "bg-info" } as const;

  const briefingSections: BriefingSections = {
    technical: facts(sections, "technical"),
    audience: facts(sections, "audience", ["segments", "pains", "goals", "geography"]),
    content: facts(sections, "content", ["pillars", "avoid"]),
    business: facts(sections, "business", ["about", "industry", "usp"]),
  };
  const briefingUpdated = status.updatedAt;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-4">
        {pinned.length ? (
          <Card>
            <CardTitleHeader title="Pinned" />
            <CardContent className="flex flex-col gap-2">
              {pinned.map((n) => (
                <div key={n.id} className="flex gap-2.5 rounded-xl bg-fill-subtle px-3.5 py-2.5 ring-1 ring-inset ring-edge">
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
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardTitleHeader title="Needs attention" aside={attention.length > 0 ? String(attention.length) : undefined} />
          {attention.length === 0 ? (
            <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
              <Check className="size-4 text-ok" />
              All clear: nothing late or overdue, feedback is recent and the profile is complete.
            </CardContent>
          ) : (
            <ul className="flex flex-col divide-y divide-edge border-t border-edge">
              {attention.map((item) => (
                <li key={item.key} className="flex items-center gap-3 px-5 py-3">
                  <span className={cn("size-2 shrink-0 rounded-full", tone[item.tone])} aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium">{item.title}</span>
                    <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
                  </span>
                  {item.action ? (
                    <Link href={item.href} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground ring-1 ring-inset ring-edge hover:bg-fill-hover hover:text-foreground">
                      {item.action}
                      <ChevronRight className="size-3" />
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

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
        />

        <Card>
          <CardTitleHeader title={`This month`} aside={monthItems.length ? `${doneCount} of ${monthItems.length} done` : undefined} />
          <CardContent className="flex flex-col gap-2.5">
            {monthItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{activeServices.some((s) => s.plans.length) ? "This month's deliverables aren't made yet. They're made on the 1st, or now from the Work tab." : "No deliverables planned. Add services and plans on the Work tab."}</p>
            ) : (
              progress.map((line) => (
                <div key={line.title} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 truncate text-[13px]">{line.title}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill-active">
                    <div className="h-full rounded-full bg-ok" style={{ width: `${Math.round((line.done / line.total) * 100)}%` }} />
                  </div>
                  <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{line.done}/{line.total}</span>
                </div>
              ))
            )}
            {lateItems.length ? <p className="text-xs text-danger">{lateItems.length} late</p> : null}
          </CardContent>
          <CardFooterLink href={`${base}/work`}>Work</CardFooterLink>
        </Card>

        <Card>
          <CardTitleHeader title="Recent activity" />
          <CardContent className="flex flex-col gap-2">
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
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        {billing ? (
          <Card>
            <CardTitleHeader title="Money" aside={client.currency} />
            <CardContent className="grid grid-cols-3 gap-2">
              {[
                { label: "Open", value: sum(open), tone: "" },
                { label: "Overdue", value: sum(overdue.filter((i) => i.currency === client.currency)), tone: overdue.length > 0 ? "text-danger" : "" },
                { label: `Paid ${today.slice(0, 4)}`, value: sum(paidThisYear), tone: "" },
              ].map((m) => (
                <div key={m.label} className="min-w-0 rounded-lg bg-fill-subtle px-2.5 py-2 ring-1 ring-inset ring-edge">
                  <p className="truncate text-[11px] text-muted-foreground">{m.label}</p>
                  <p className={cn("truncate text-sm font-semibold tabular-nums", m.tone)} title={formatMoney(m.value, client.currency)}>
                    {formatMoney(m.value, client.currency).replace(`${client.currency} `, "").replace(/\.00$/, "")}
                  </p>
                </div>
              ))}
            </CardContent>
            <CardFooterLink href={`${base}/invoices`}>Invoices</CardFooterLink>
          </Card>
        ) : null}

        <Card>
          <CardTitleHeader title="Crew" aside={client.crew.length > 0 ? String(client.crew.length) : undefined} />
          <CardContent className="flex flex-col gap-2.5">
            {client.crew.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody on this crew yet.</p>
            ) : (
              client.crew.map((m) => {
                const readAt = reads[m.id];
                const upToDate = Boolean(readAt && (!briefingUpdated || readAt >= briefingUpdated));
                return (
                  <div key={m.id} className="flex items-center gap-2.5">
                    <MemberAvatar userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">{m.full_name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {[m.crewRole === "lead" ? "Lead" : null, m.discipline ? DISCIPLINE_LABEL[m.discipline] : null].filter(Boolean).join(" · ") || (m.designation ?? "Member")}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {m.vault && !m.leader ? <KeyRound className="size-3.5 text-muted-foreground" aria-label="Vault" /> : null}
                      {m.invoices && !m.leader ? <Receipt className="size-3.5 text-muted-foreground" aria-label="Invoices" /> : null}
                      <span
                        className={cn("grid size-4 place-items-center rounded-full", upToDate ? "bg-ok/15 text-ok" : "border border-dashed border-line-strong")}
                        title={upToDate ? "Read the latest briefing" : "Hasn't read the latest briefing"}
                        aria-label={upToDate ? "Read the latest briefing" : "Hasn't read the latest briefing"}
                      >
                        {upToDate ? <Check className="size-2.5" /> : null}
                      </span>
                    </span>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Profile" aside={`${completeCount} of ${checklist.length}`} />
          <CardContent className="flex flex-col gap-1">
            <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-fill-active">
              <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${Math.round((completeCount / checklist.length) * 100)}%` }} />
            </div>
            {checklist.map((c) => (
              <Link key={c.key} href={c.href} className="flex items-center justify-between gap-2 rounded-md py-1 text-[13px] hover:text-foreground">
                <span className={cn("truncate", c.done ? "text-foreground" : "text-muted-foreground")}>{c.label}</span>
                {c.done ? (
                  <span className="grid size-4 shrink-0 place-items-center rounded-full bg-ok/15 text-ok"><Check className="size-2.5" /></span>
                ) : (
                  <span className="size-4 shrink-0 rounded-full border border-dashed border-line-strong" aria-label="Missing" />
                )}
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Contact" />
          <CardContent>
            {contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contacts yet.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {contacts.slice(0, 3).map((c) => (
                  <li key={c.id} className="flex flex-col text-[13px]">
                    <span className="truncate font-medium">{c.name}{c.role ? <span className="font-normal text-muted-foreground"> · {c.role}</span> : null}</span>
                    {c.email ? <a href={`mailto:${c.email}`} className="truncate text-muted-foreground hover:text-foreground">{c.email}</a> : null}
                    {c.phone ? <a href={`tel:${c.phone.replace(/\s+/g, "")}`} className="truncate text-muted-foreground hover:text-foreground">{c.phone}</a> : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
          <CardFooterLink href={`${base}/profile`}>
            <span className="flex items-center gap-1.5"><MessageSquare className="size-3.5" aria-hidden />All contacts and channels</span>
          </CardFooterLink>
        </Card>
      </div>
    </div>
  );
}
