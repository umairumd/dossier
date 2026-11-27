import { notFound } from "next/navigation";
import { ActivityFeed } from "@/components/analytics/activity-feed";
import { TabPage } from "@/components/shared/tab-page";
import { Card, CardContent } from "@/components/ui/card";
import { clientContext } from "@/lib/clients/access";
import { todayInTimezone } from "@/lib/helpers/dates";
import { getClientActivity } from "@/lib/supabase/queries/clients/clients";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

export const metadata = { title: "Client · Activity" };

export default async function ClientActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ctx, activity, settings] = await Promise.all([clientContext(), getClientActivity(id), getOrganizationSettings()]);
  if (!ctx) notFound();
  return (
    <TabPage description={activity.length === 0 ? "Nothing yet" : `${activity.length} ${activity.length === 1 ? "entry" : "entries"}, newest first`}>
      <Card>
        <CardContent>
          <ActivityFeed items={activity} emptyMessage="Nothing has happened on this client yet." currentUserId={ctx.me.id} timeZone={settings.timezone} todayKey={todayInTimezone(settings.timezone)} />
        </CardContent>
      </Card>
    </TabPage>
  );
}
