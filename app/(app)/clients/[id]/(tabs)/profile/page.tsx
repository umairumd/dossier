import { notFound } from "next/navigation";
import { ChannelsCard } from "@/components/clients/profile/channels-card";
import { ContactsCard } from "@/components/clients/profile/contacts-card";
import { RulesCard } from "@/components/clients/profile/rules-card";
import { IntakeSectionCard } from "@/components/clients/intake-section-card";
import { TabPage } from "@/components/shared/tab-page";
import { CLIENT_SECTIONS } from "@/lib/clients/sections";
import { getClient, getClientSections, getClientVault } from "@/lib/supabase/queries/clients/clients";
import { getClientChannels, getClientContacts, getClientRules } from "@/lib/supabase/queries/clients/knowledge";

export const metadata = { title: "Client · Profile" };

/**
 * Everything the crew should know about the client that isn't the brand
 * or the work: rules and preferences, the client's people and channels,
 * and the profile sections (business, audience, competitors …).
 */
export default async function ClientProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [client, sections, rules, contacts, channels, vault] = await Promise.all([
    getClient(id),
    getClientSections(id),
    getClientRules(id),
    getClientContacts(id),
    getClientChannels(id),
    getClientVault(id),
  ]);
  if (!client) notFound();
  const visible = CLIENT_SECTIONS.filter((d) => client.sensitive || !d.sensitive);
  return (
    <TabPage description="What everyone on the crew should know. Every change shows on the Activity tab, and every section keeps its previous versions.">
      <RulesCard clientId={id} rules={rules} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ContactsCard clientId={id} contacts={contacts} />
        <ChannelsCard clientId={id} channels={channels} vaultEntries={vault ? vault.map((v) => ({ id: v.id, label: v.label })) : null} />
      </div>
      <div className="grid items-stretch gap-4 md:grid-cols-2">
        {visible.map((definition) => (
          <IntakeSectionCard key={definition.key} clientId={id} definition={definition} section={sections.find((s) => s.section === definition.key) ?? null} />
        ))}
      </div>
    </TabPage>
  );
}
