import { Suspense } from "react";
import { ClientList } from "@/components/clients/client-list";
import { NewClientDialog } from "@/components/clients/new-client-dialog";
import { TabPage, TabPageSkeleton } from "@/components/shared/tab-page";
import { DataListSkeleton } from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { canManageClients, clientContext } from "@/lib/clients/access";
import type { ClientStatus } from "@/lib/clients/types";
import { getManagerCandidates, listClients } from "@/lib/supabase/queries/clients/clients";

const NOUN: Record<ClientStatus, string> = { active: "active client", prospect: "prospect", paused: "paused client", archived: "archived client" };

/** One status tab of the Clients directory. */
export function ClientsTab({ status }: { status: ClientStatus }) {
  return (
    <Suspense fallback={<ClientsTabSkeleton />}>
      <ClientsTabBody status={status} />
    </Suspense>
  );
}

async function ClientsTabBody({ status }: { status: ClientStatus }) {
  const [ctx, all] = await Promise.all([clientContext(), listClients()]);
  const canManage = ctx ? canManageClients(ctx) : false;
  const candidates = canManage ? await getManagerCandidates() : [];
  const clients = all.filter((c) => c.status === status);
  const action = <NewClientDialog candidates={candidates} canAdd={canManage} />;
  return (
    <TabPage description={`${clients.length} ${NOUN[status]}${clients.length === 1 ? "" : "s"}`} action={action} phoneAction={false}>
      <ClientList clients={clients} status={status} canManage={canManage} phoneAction={action} />
    </TabPage>
  );
}

export function ClientsTabSkeleton() {
  return (
    <TabPageSkeleton label="clients" action="button" actionClassName="w-[118px]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-full rounded-lg" />
        <DataListSkeleton
          columns="minmax(0,1.6fr) minmax(0,1.2fr) minmax(0,1fr) 7rem 6rem 2.5rem"
          header={["Client", "Services", "Account managers", "Health", "Last activity", ""]}
          rows={5}
          cells={["text", "text", "text", "text", "text", "action"]}
        />
      </div>
    </TabPageSkeleton>
  );
}
