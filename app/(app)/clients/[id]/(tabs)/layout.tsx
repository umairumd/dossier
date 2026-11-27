import { notFound } from "next/navigation";
import { ClientHeader } from "@/components/clients/client-header";
import { PageTabs, type PageTab } from "@/components/shared/page-tabs";
import { canBill, canManageClients, clientContext } from "@/lib/clients/access";
import { getClient, getManagerCandidates } from "@/lib/supabase/queries/clients/clients";

/**
 * One client. The header and tab row render once here; each tab fills in
 * below, so moving between Overview, Intake, Files… keeps the top still.
 */
export default async function ClientLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const { id } = await params;
  const [client, ctx] = await Promise.all([getClient(id), clientContext()]);
  if (!client || !ctx) notFound();
  const canManage = canManageClients(ctx);
  const candidates = canManage ? await getManagerCandidates() : [];

  const base = `/clients/${id}`;
  // Grouped by job: the client today, the work, what to know, what happened, money, records.
  const tabs: PageTab[] = [
    { key: "overview", label: "Overview", href: base },
    { key: "work", label: "Work", href: `${base}/work` },
    { key: "guide", label: "Guide", href: `${base}/guide` },
    { key: "activity", label: "Activity", href: `${base}/activity` },
  ];
  if (canBill(ctx, id) || ctx.documents) tabs.push({ key: "money", label: "Money", href: `${base}/money` });
  tabs.push({ key: "files", label: "Files", href: `${base}/files` });
  if (client.sensitive) tabs.push({ key: "vault", label: "Vault", href: `${base}/vault` });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <ClientHeader client={client} candidates={candidates} canManage={canManage} leader={ctx.leader} />
        <PageTabs label="Client views" tabs={tabs} />
      </div>
      {children}
    </div>
  );
}
