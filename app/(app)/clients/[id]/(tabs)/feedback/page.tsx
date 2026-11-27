import { notFound } from "next/navigation";
import { HealthBadge } from "@/components/clients/badges";
import { AddFeedbackDialog, FeedbackList, FeedbackQuestionsDialog } from "@/components/clients/feedback";
import { TabPage } from "@/components/shared/tab-page";
import { clientContext } from "@/lib/clients/access";
import { getClient, getClientFeedback, getFeedbackQuestions } from "@/lib/supabase/queries/clients/clients";

export const metadata = { title: "Client · Feedback" };

export default async function ClientFeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ctx, client, entries, questions] = await Promise.all([clientContext(), getClient(id), getClientFeedback(id), getFeedbackQuestions()]);
  if (!ctx || !client) notFound();
  return (
    <TabPage
      description={
        <span className="flex items-center gap-2">
          <HealthBadge status={client.healthStatus} score={client.healthScore} />
          <span>
            {entries.length === 0
              ? "Add one after each check-in. Health comes from the last five."
              : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · health from the last ${Math.min(entries.length, 5)}`}
          </span>
        </span>
      }
      action={
        <>
          {ctx.leader ? <FeedbackQuestionsDialog questions={questions} /> : null}
          <AddFeedbackDialog clientId={id} questions={questions} />
        </>
      }
    >
      <FeedbackList clientId={id} entries={entries} questions={questions} meId={ctx.me.id} leader={ctx.leader} />
    </TabPage>
  );
}
