import { notFound } from "next/navigation";
import { IntakeSectionCard } from "@/components/clients/intake-section-card";
import { TabPage } from "@/components/shared/tab-page";
import { CLIENT_SECTIONS } from "@/lib/clients/sections";
import { getClient, getClientSections } from "@/lib/supabase/queries/clients/clients";

export const metadata = { title: "Client · Intake" };

export default async function ClientIntakePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, sections] = await Promise.all([getClient(id), getClientSections(id)]);
  if (!client) notFound();
  const visible = CLIENT_SECTIONS.filter((d) => client.sensitive || !d.sensitive);
  return (
    <TabPage description={`${client.sectionsFilled} of ${client.sectionsTotal} sections filled in. Every save keeps the previous version.`}>
      <div className="grid items-stretch gap-4 md:grid-cols-2">
        {visible.map((definition) => (
          <IntakeSectionCard key={definition.key} clientId={id} definition={definition} section={sections.find((s) => s.section === definition.key) ?? null} />
        ))}
      </div>
    </TabPage>
  );
}
