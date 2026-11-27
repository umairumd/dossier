import { notFound } from "next/navigation";
import { BrandKitView } from "@/components/clients/brand/brand-kit";
import { RulesCard } from "@/components/clients/profile/rules-card";
import { TabPage } from "@/components/shared/tab-page";
import { getClient } from "@/lib/supabase/queries/clients/clients";
import { getClientBrand, getClientRules } from "@/lib/supabase/queries/clients/knowledge";

export const metadata = { title: "Client · Brand" };

/** The brand kit: what every designer, writer and developer works from. */
export default async function ClientBrandPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, brand, rules] = await Promise.all([getClient(id), getClientBrand(id), getClientRules(id)]);
  if (!client) notFound();
  const designRules = rules.filter((r) => r.discipline === "design" || r.discipline === "content" || r.discipline === "everyone");
  return (
    <TabPage description="Logos, colours, type and voice in one place. Every save keeps the previous version; the crew is asked to re-read the briefing when it changes.">
      <BrandKitView clientId={id} brand={brand} />
      {designRules.length ? <RulesCard clientId={id} rules={designRules} compact /> : null}
    </TabPage>
  );
}
