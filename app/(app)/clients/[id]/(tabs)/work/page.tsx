import { notFound } from "next/navigation";
import { WorkBoard } from "@/components/clients/work/work-board";
import { ServicesCard } from "@/components/clients/work/services-card";
import { TabPage } from "@/components/shared/tab-page";
import { canManageClients, clientContext, gateClient } from "@/lib/clients/access";
import { isPeriod, planSlots } from "@/lib/clients/deliverables";
import { todayInTimezone } from "@/lib/helpers/dates";
import { getClientAudience, getClientChannels } from "@/lib/supabase/queries/clients/knowledge";
import { getClient } from "@/lib/supabase/queries/clients/clients";
import { getClientDeliverables, getClientServices } from "@/lib/supabase/queries/clients/work";
import { getTaskBoards } from "@/lib/supabase/queries/tasks";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

export const metadata = { title: "Client · Work" };

/** What we do for the client and this month's deliverables. */
export default async function ClientWorkPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  const [{ id }, { month }] = await Promise.all([params, searchParams]);
  const [ctx, settings] = await Promise.all([clientContext(), getOrganizationSettings()]);
  if (!ctx) notFound();
  const gate = await gateClient(ctx, id);
  if (!gate) notFound();
  const today = todayInTimezone(settings.timezone);
  const period = isPeriod(month) ? month : today.slice(0, 7);
  const [services, channels, people, deliverables, client, boards] = await Promise.all([
    getClientServices(id),
    getClientChannels(id),
    getClientAudience(id),
    getClientDeliverables(id, period),
    getClient(id),
    getTaskBoards(),
  ]);
  if (!client) notFound();

  // How many the plans make this month, to offer making them now.
  const monthStart = `${period}-01`;
  const plannedCount = services
    .filter((s) => s.status === "active" && (!s.startsOn || s.startsOn.slice(0, 7) <= period) && (!s.endsOn || s.endsOn >= monthStart))
    .flatMap((s) => s.plans.filter((p) => p.active && p.cadence !== "one_off"))
    .reduce((n, p) => n + planSlots(p, period).length, 0);

  return (
    <TabPage>
      <WorkBoard
        clientId={id}
        clientName={client.name}
        period={period}
        today={today}
        viewerId={ctx.me.id}
        deliverables={deliverables}
        services={services}
        people={people}
        crew={client.crew.map((m) => ({ id: m.id, name: m.full_name, avatar: m.avatar, discipline: m.discipline }))}
        plannedCount={plannedCount}
        boards={boards}
      />
      <ServicesCard clientId={id} currency={gate.currency} services={services} channels={channels} people={people} canBill={gate.invoices} canRemove={canManageClients(ctx)} />
    </TabPage>
  );
}
