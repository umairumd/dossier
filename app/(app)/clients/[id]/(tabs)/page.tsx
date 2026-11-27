import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityFeed } from "@/components/analytics/activity-feed";
import { HealthBadge } from "@/components/clients/badges";
import { TabPage } from "@/components/shared/tab-page";
import { Card, CardContent, CardFooterLink, CardTitleHeader } from "@/components/ui/card";
import { clientContext } from "@/lib/clients/access";
import { formatMoney } from "@/lib/clients/money";
import { formatDate, todayInTimezone } from "@/lib/helpers/dates";
import { getClient, getClientActivity, getClientFeedback, getFeedbackQuestions } from "@/lib/supabase/queries/clients/clients";
import { listDocuments } from "@/lib/supabase/queries/clients/documents";
import { listInvoices } from "@/lib/supabase/queries/clients/invoices";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

export const metadata = { title: "Client" };

export default async function ClientOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, ctx] = await Promise.all([getClient(id), clientContext()]);
  if (!client || !ctx) notFound();
  const [activity, feedback, questions, invoices, documents, settings] = await Promise.all([
    getClientActivity(id),
    getClientFeedback(id),
    getFeedbackQuestions(),
    ctx.finance ? listInvoices(id) : Promise.resolve([]),
    ctx.documents ? listDocuments(id) : Promise.resolve([]),
    getOrganizationSettings(),
  ]);
  const base = `/clients/${id}`;
  const latest = feedback[0] ?? null;
  const open = invoices.filter((i) => i.status === "sent");
  const overdue = open.filter((i) => i.overdue);
  const liveDocs = documents.filter((d) => d.status === "draft" || d.status === "sent");

  return (
    <TabPage description={client.summary ?? "No summary yet. Edit the client to add one."}>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col">
          <CardTitleHeader title="Intake" aside={`${client.sectionsFilled} of ${client.sectionsTotal} sections`} />
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="h-1.5 overflow-hidden rounded-full bg-fill-active">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${client.sectionsTotal ? Math.round((client.sectionsFilled / client.sectionsTotal) * 100) : 0}%` }} />
            </div>
            <p className="text-muted-foreground">
              {client.sectionsFilled === 0
                ? "Nothing filled in yet. The intake is what proposals and briefs are written from."
                : client.sectionsFilled === client.sectionsTotal
                  ? "Everything is filled in."
                  : `${client.sectionsTotal - client.sectionsFilled} section${client.sectionsTotal - client.sectionsFilled === 1 ? "" : "s"} still empty.`}
            </p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              <dt className="text-muted-foreground">Client since</dt>
              <dd>{client.startedOn ? formatDate(client.startedOn) : "—"}</dd>
              <dt className="text-muted-foreground">Invoiced in</dt>
              <dd>{client.currency}</dd>
            </dl>
          </CardContent>
          <CardFooterLink href={`${base}/intake`}>Open the intake</CardFooterLink>
        </Card>

        <Card className="flex flex-col">
          <CardTitleHeader title="Health" aside={<HealthBadge status={client.healthStatus} score={client.healthScore} />} />
          <CardContent className="flex flex-col gap-2 text-sm">
            {latest ? (
              <>
                <p className="text-muted-foreground">
                  Last feedback {formatDate(latest.entryDate)}{latest.authorName ? ` by ${latest.authorName}` : ""}.
                </p>
                <ul className="flex flex-col gap-1">
                  {questions.filter((q) => q.kind === "score" && typeof latest.scores[q.id] === "number").slice(0, 4).map((q) => (
                    <li key={q.id} className="flex items-center justify-between gap-3">
                      <span className="truncate text-muted-foreground">{q.label}</span>
                      <span className="tabular-nums">{String(latest.scores[q.id])}/5</span>
                    </li>
                  ))}
                </ul>
                {latest.notes ? <p className="line-clamp-3 text-muted-foreground">{latest.notes}</p> : null}
              </>
            ) : (
              <p className="text-muted-foreground">No feedback logged yet. Score the relationship after each check-in and the health follows.</p>
            )}
          </CardContent>
          <CardFooterLink href={`${base}/feedback`}>{latest ? "All feedback" : "Add feedback"}</CardFooterLink>
        </Card>

        {ctx.finance ? (
          <Card className="flex flex-col">
            <CardTitleHeader title="Money" aside={overdue.length > 0 ? <span className="text-danger">{overdue.length} overdue</span> : `${open.length} open`} />
            <CardContent className="flex flex-col gap-2 text-sm">
              {open.length === 0 ? (
                <p className="text-muted-foreground">Nothing outstanding.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {open.slice(0, 4).map((invoice) => (
                    <li key={invoice.id} className="flex items-center justify-between gap-3">
                      <Link href={`/invoices/${invoice.id}`} className="truncate hover:underline underline-offset-4">
                        {invoice.number}
                        {invoice.overdue ? <span className="ml-2 text-xs text-danger">overdue</span> : null}
                      </Link>
                      <span className="tabular-nums">{formatMoney(invoice.total, invoice.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {ctx.documents && liveDocs.length > 0 ? (
                <p className="text-muted-foreground">
                  {liveDocs.length} {liveDocs.length === 1 ? "document" : "documents"} in progress.
                </p>
              ) : null}
            </CardContent>
            <CardFooterLink href={`${base}/invoices`}>Invoices</CardFooterLink>
          </Card>
        ) : ctx.documents ? (
          <Card className="flex flex-col">
            <CardTitleHeader title="Proposals" aside={`${liveDocs.length} in progress`} />
            <CardContent className="flex flex-col gap-1 text-sm">
              {liveDocs.length === 0 ? (
                <p className="text-muted-foreground">No proposals or agreements in progress.</p>
              ) : (
                liveDocs.slice(0, 4).map((d) => (
                  <Link key={d.id} href={`/documents/${d.id}`} className="truncate hover:underline underline-offset-4">
                    {d.title}
                  </Link>
                ))
              )}
            </CardContent>
            <CardFooterLink href={`${base}/documents`}>Proposals and agreements</CardFooterLink>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardTitleHeader title="Recent activity" />
        <CardContent>
          <ActivityFeed
            items={activity.slice(0, 8)}
            emptyMessage="Nothing has happened on this client yet."
            currentUserId={ctx.me.id}
            timeZone={settings.timezone}
            todayKey={todayInTimezone(settings.timezone)}
          />
        </CardContent>
        {activity.length > 8 ? <CardFooterLink href={`${base}/activity`}>All activity</CardFooterLink> : null}
      </Card>
    </TabPage>
  );
}
