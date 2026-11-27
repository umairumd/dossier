import { notFound } from "next/navigation";
import { ClientTimeline } from "@/components/clients/timeline/client-timeline";
import { TabPage } from "@/components/shared/tab-page";
import { Card, CardContent } from "@/components/ui/card";
import { clientContext, gateClient } from "@/lib/clients/access";
import { todayInTimezone } from "@/lib/helpers/dates";
import { getClientAudience } from "@/lib/supabase/queries/clients/knowledge";
import { loadTimeline, loadTimelineActors } from "@/lib/supabase/queries/clients/timeline";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

export const metadata = { title: "Client · Activity" };

export default async function ClientActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ctx, settings] = await Promise.all([clientContext(), getOrganizationSettings()]);
  if (!ctx) notFound();
  const gate = await gateClient(ctx, id);
  if (!gate) notFound();
  const [page, actors, audience] = await Promise.all([
    loadTimeline(ctx, gate, { timeZone: settings.timezone }),
    loadTimelineActors(ctx, id),
    getClientAudience(id),
  ]);
  return (
    <TabPage description="Everything that happened on this client, newest first. Post meeting notes and client feedback here so the whole crew knows.">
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
