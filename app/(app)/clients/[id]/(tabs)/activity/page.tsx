import { notFound } from "next/navigation";
import { HealthScore } from "@/components/clients/badges";
import { AddFeedbackDialog, FeedbackList, FeedbackQuestionsDialog } from "@/components/clients/feedback";
import { SubTabs } from "@/components/clients/sub-tabs";
import { ClientTimeline } from "@/components/clients/timeline/client-timeline";
import { TabPage } from "@/components/shared/tab-page";
import { Card, CardContent } from "@/components/ui/card";
import { clientContext, gateClient } from "@/lib/clients/access";
import { todayInTimezone } from "@/lib/helpers/dates";
import { getClient, getClientFeedback, getFeedbackQuestions } from "@/lib/supabase/queries/clients/clients";
import { getClientAudience } from "@/lib/supabase/queries/clients/knowledge";
import { loadTimeline, loadTimelineActors } from "@/lib/supabase/queries/clients/timeline";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

export const metadata = { title: "Client · Activity" };

/** What happened on the client (the timeline), and the client's own feedback with the health it gives. */
export default async function ClientActivityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  const [{ id }, { view }] = await Promise.all([params, searchParams]);
  const [ctx, settings] = await Promise.all([clientContext(), getOrganizationSettings()]);
  if (!ctx) notFound();
  const gate = await gateClient(ctx, id);
  if (!gate) notFound();
  const base = `/clients/${id}/activity`;
  const [client, feedback] = await Promise.all([getClient(id), getClientFeedback(id)]);
  if (!client) notFound();

  const switcher = (
    <SubTabs
      label="Activity views"
      items={[
        { key: "timeline", label: "Timeline", href: base, active: view !== "feedback" },
        {
          key: "feedback",
          label: (
            <>
              Feedback
              {client.healthScore != null ? <span className="text-muted-foreground tabular-nums">{client.healthScore}</span> : <span className="text-muted-foreground tabular-nums">{feedback.length}</span>}
            </>
          ),
          href: `${base}?view=feedback`,
          active: view === "feedback",
        },
      ]}
    />
  );

  if (view === "feedback") {
    const questions = await getFeedbackQuestions();
    return (
      <TabPage
        description={switcher}
        action={
          <>
            {ctx.leader ? <FeedbackQuestionsDialog questions={questions} /> : null}
            <AddFeedbackDialog clientId={id} questions={questions} />
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <HealthScore status={client.healthStatus} score={client.healthScore} />
          <span>
            {feedback.length === 0
              ? "Add one after each check-in. Health comes from the last five."
              : `${feedback.length} ${feedback.length === 1 ? "entry" : "entries"} · health from the last ${Math.min(feedback.length, 5)}`}
          </span>
        </div>
        <FeedbackList clientId={id} entries={feedback} questions={questions} meId={ctx.me.id} leader={ctx.leader} />
      </TabPage>
    );
  }

  const [page, actors, audience] = await Promise.all([
    loadTimeline(ctx, gate, { timeZone: settings.timezone }),
    loadTimelineActors(ctx, id),
    getClientAudience(id),
  ]);
  return (
    <TabPage description={switcher}>
      <Card>
        <CardContent>
          <ClientTimeline
            clientId={id}
            initial={page}
            me={{ id: ctx.me.id, name: ctx.me.full_name ?? "You", avatar: ctx.me.avatar ?? null }}
            audience={audience}
            actors={actors}
            leader={ctx.leader}
            timeZone={settings.timezone}
            todayKey={todayInTimezone(settings.timezone)}
            canSeeMoney={gate.invoices}
            canSeeSystem={gate.vault}
          />
        </CardContent>
      </Card>
    </TabPage>
  );
}
