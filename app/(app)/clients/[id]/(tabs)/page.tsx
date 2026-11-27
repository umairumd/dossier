import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronRight, KeyRound, Receipt } from "lucide-react";
import { ActivityFeed } from "@/components/analytics/activity-feed";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Card, CardContent, CardFooterLink, CardTitleHeader } from "@/components/ui/card";
import { canBill, clientContext } from "@/lib/clients/access";
import { formatMoney } from "@/lib/clients/money";
import { CLIENT_SECTIONS } from "@/lib/clients/sections";
import { formatDate, todayInTimezone } from "@/lib/helpers/dates";
import { getClient, getClientActivity, getClientFeedback, getClientSections } from "@/lib/supabase/queries/clients/clients";
import { listDocuments } from "@/lib/supabase/queries/clients/documents";
import { listInvoices } from "@/lib/supabase/queries/clients/invoices";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { cn } from "@/lib/utils";

export const metadata = { title: "Client" };

type Attention = { key: string; tone: "danger" | "warn" | "info"; title: string; detail: string; href: string; action: string };

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

function hasValue(value: unknown): boolean {
  return Array.isArray(value) ? value.some((v) => String(v).trim()) : typeof value === "string" && value.trim() !== "";
}

/**
 * A client at a glance. The main column is what needs doing and what
 * happened; the rail is the facts (money, crew, intake, contact), short.
 */
export default async function ClientOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, ctx] = await Promise.all([getClient(id), clientContext()]);
  if (!client || !ctx) notFound();
  const billing = canBill(ctx, id);
  const [activity, feedback, sections, invoices, documents, settings] = await Promise.all([
    getClientActivity(id),
    getClientFeedback(id),
    getClientSections(id),
    billing ? listInvoices(id) : Promise.resolve([]),
    listDocuments(id),
    getOrganizationSettings(),
  ]);
  const base = `/clients/${id}`;
  const today = todayInTimezone(settings.timezone);

  // Intake, section by section (sensitive ones only for those who may see them).
  const visibleSections = CLIENT_SECTIONS.filter((d) => client.sensitive || !d.sensitive);
  const filledKeys = new Set(
    sections.filter((s) => Object.values(s.content ?? {}).some(hasValue)).map((s) => s.section),
  );
  const emptySections = visibleSections.filter((d) => !filledKeys.has(d.key));

  // Money, in the client's currency.
  const sameCurrency = invoices.filter((i) => i.currency === client.currency);
  const open = sameCurrency.filter((i) => i.status === "sent");
  const overdue = invoices.filter((i) => i.overdue);
  const sum = (list: typeof invoices) => list.reduce((total, i) => total + i.total, 0);
  const paidThisYear = sameCurrency.filter((i) => i.status === "paid" && (i.paidAt ?? i.issueDate).slice(0, 4) === today.slice(0, 4));

  // What needs doing, most urgent first.
  const attention: Attention[] = [];
  for (const invoice of overdue.slice(0, 3)) {
    const late = invoice.dueDate ? daysBetween(invoice.dueDate, today) : 0;
    attention.push({
      key: `inv-${invoice.id}`,
      tone: "danger",
      title: `${invoice.number} is ${late === 1 ? "1 day" : `${late} days`} overdue`,
      detail: `${formatMoney(invoice.total, invoice.currency)} · due ${invoice.dueDate ? formatDate(invoice.dueDate) : "—"}`,
      href: `/invoices/${invoice.id}`,
      action: "Open invoice",
    });
  }
  const latest = feedback[0] ?? null;
  if (client.status === "active") {
    if (!latest) {
      attention.push({ key: "feedback", tone: "warn", title: "No feedback yet", detail: "Score the relationship after a check-in; health follows from it.", href: `${base}/feedback`, action: "Add feedback" });
    } else {
      const since = daysBetween(latest.entryDate, today);
      if (since > 30) attention.push({ key: "feedback", tone: "warn", title: `No feedback in ${since} days`, detail: `Last on ${formatDate(latest.entryDate)}${latest.authorName ? ` by ${latest.authorName}` : ""}.`, href: `${base}/feedback`, action: "Add feedback" });
    }
  }
  const waiting = documents.filter((d) => d.status === "sent");
  for (const doc of waiting.slice(0, 2)) {
    attention.push({ key: `doc-${doc.id}`, tone: "info", title: `“${doc.title}” is waiting for a reply`, detail: doc.kind === "proposal" ? "Proposal sent" : "Agreement sent", href: `/documents/${doc.id}`, action: "Open" });
  }
  if (emptySections.length > 0) {
    attention.push({
      key: "intake",
      tone: "info",
      title: `Intake is ${visibleSections.length - emptySections.length} of ${visibleSections.length}`,
      detail: `${emptySections.slice(0, 3).map((d) => d.title).join(", ")}${emptySections.length > 3 ? ` and ${emptySections.length - 3} more` : ""} still empty.`,
      href: `${base}/intake#${emptySections[0].key}`,
      action: "Continue intake",
    });
  }
  if (!client.crew.some((m) => m.crewRole === "lead")) {
    attention.push({ key: "crew", tone: "info", title: "No lead on the crew", detail: "Put the client's main person on the crew as Lead (Crew, top right).", href: base, action: "" });
  }

  const tone = { danger: "bg-danger", warn: "bg-warn", info: "bg-info" } as const;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      {/* main column */}
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardTitleHeader title="Needs attention" aside={attention.length > 0 ? String(attention.length) : undefined} />
          {attention.length === 0 ? (
            <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
              <Check className="size-4 text-ok" />
              All clear: nothing overdue, feedback is recent and the intake is complete.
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

        <Card>
          <CardTitleHeader title="About" />
          <CardContent className="text-sm">
            {client.summary ? (
              <p className="whitespace-pre-wrap text-muted-foreground">{client.summary}</p>
            ) : (
              <p className="text-muted-foreground">No summary yet. A few lines on who they are and what we&apos;re doing for them: Edit, then Edit details.</p>
            )}
            {client.services.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {client.services.map((s) => (
                  <span key={s} className="rounded-md bg-fill-subtle px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-inset ring-edge">{s}</span>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Recent activity" />
          <CardContent>
            <ActivityFeed
              items={activity.slice(0, 6)}
              emptyMessage="Nothing has happened on this client yet."
              currentUserId={ctx.me.id}
              timeZone={settings.timezone}
              todayKey={today}
            />
          </CardContent>
          {activity.length > 6 ? <CardFooterLink href={`${base}/activity`}>All activity</CardFooterLink> : null}
        </Card>
      </div>

      {/* rail */}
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
              client.crew.map((m) => (
                <div key={m.id} className="flex items-center gap-2.5">
                  <MemberAvatar userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm">{m.full_name}</span>
                    <span className="truncate text-xs text-muted-foreground">{m.leader ? "Owner or admin" : (m.designation ?? (m.crewRole === "lead" ? "Lead" : "Member"))}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {m.crewRole === "lead" ? <span className="rounded-md px-1.5 text-[11px] text-muted-foreground ring-1 ring-inset ring-edge">Lead</span> : null}
                    {m.vault && !m.leader ? <KeyRound className="size-3.5 text-muted-foreground" aria-label="Vault" /> : null}
                    {m.invoices && !m.leader ? <Receipt className="size-3.5 text-muted-foreground" aria-label="Invoices" /> : null}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Intake" aside={`${visibleSections.length - emptySections.length} of ${visibleSections.length}`} />
          <CardContent className="flex flex-col gap-1">
            <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-fill-active">
              <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${visibleSections.length ? Math.round(((visibleSections.length - emptySections.length) / visibleSections.length) * 100) : 0}%` }} />
            </div>
            {visibleSections.map((d) => {
              const done = filledKeys.has(d.key);
              return (
                <Link key={d.key} href={`${base}/intake#${d.key}`} className="flex items-center justify-between gap-2 rounded-md py-1 text-[13px] hover:text-foreground">
                  <span className={cn("truncate", done ? "text-foreground" : "text-muted-foreground")}>{d.title}</span>
                  {done ? (
                    <span className="grid size-4 shrink-0 place-items-center rounded-full bg-ok/15 text-ok"><Check className="size-2.5" /></span>
                  ) : (
                    <span className="size-4 shrink-0 rounded-full border border-dashed border-line-strong" aria-label="Empty" />
                  )}
                </Link>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardTitleHeader title="Contact" />
          <CardContent>
            <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
              <dt className="text-muted-foreground">Person</dt>
              <dd className="truncate">{client.contactName ?? "—"}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="truncate">{client.email ? <a href={`mailto:${client.email}`} className="hover:text-muted-foreground">{client.email}</a> : "—"}</dd>
              <dt className="text-muted-foreground">Phone</dt>
              <dd className="truncate">{client.phone ? <a href={`tel:${client.phone.replace(/\s+/g, "")}`} className="hover:text-muted-foreground">{client.phone}</a> : "—"}</dd>
              <dt className="text-muted-foreground">Website</dt>
              <dd className="truncate">
                {client.website ? (
                  <a href={/^https?:\/\//.test(client.website) ? client.website : `https://${client.website}`} target="_blank" rel="noreferrer" className="hover:text-muted-foreground">
                    {client.website.replace(/^https?:\/\//, "")}
                  </a>
                ) : "—"}
              </dd>
              <dt className="text-muted-foreground">Location</dt>
              <dd className="truncate">{client.location ?? "—"}</dd>
              <dt className="text-muted-foreground">Since</dt>
              <dd className="truncate">{client.startedOn ? formatDate(client.startedOn) : "—"}</dd>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
