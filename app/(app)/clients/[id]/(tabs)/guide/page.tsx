import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { BrandKitView } from "@/components/clients/brand/brand-kit";
import { GuideLayoutSwitch, type GuideLayout } from "@/components/clients/guide/layout-switch";
import { GuideIndex } from "@/components/clients/guide/guide-index";
import { IntakeSectionCard } from "@/components/clients/intake-section-card";
import { ChannelsCard } from "@/components/clients/profile/channels-card";
import { ContactsCard } from "@/components/clients/profile/contacts-card";
import { RulesCard } from "@/components/clients/profile/rules-card";
import { guideChecklist } from "@/lib/clients/completeness";
import { CLIENT_SECTIONS, sectionFilled } from "@/lib/clients/sections";
import { getClient, getClientSections, getClientVault } from "@/lib/supabase/queries/clients/clients";
import { getClientBrand, getClientChannels, getClientContacts, getClientRules } from "@/lib/supabase/queries/clients/knowledge";
import { getClientServices } from "@/lib/supabase/queries/clients/work";
import { cn } from "@/lib/utils";

export const metadata = { title: "Client · Guide" };

/**
 * Everything the crew should know about the client, in one place: rules,
 * people and channels, the brand kit, and the profile sections. Two
 * layouts to choose from: a grid that shows a lot at once, or one column
 * with an index down the side.
 */
export default async function ClientGuidePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ layout?: string }> }) {
  const [{ id }, { layout: asked }, jar] = await Promise.all([params, searchParams, cookies()]);
  const remembered = jar.get("guide_layout")?.value;
  const layout: GuideLayout = asked === "index" || asked === "grid" ? asked : remembered === "index" ? "index" : "grid";

  const [client, sections, rules, contacts, channels, vault, brand, services] = await Promise.all([
    getClient(id),
    getClientSections(id),
    getClientRules(id),
    getClientContacts(id),
    getClientChannels(id),
    getClientVault(id),
    getClientBrand(id),
    getClientServices(id),
  ]);
  if (!client) notFound();

  const base = `/clients/${id}`;
  const checklist = guideChecklist({ base, kit: brand.kit, sections, contacts, channels, rules, services, crew: client.crew });
  const complete = checklist.filter((c) => c.done).length;
  const missing = checklist.filter((c) => !c.done);

  const visible = CLIENT_SECTIONS.filter((d) => client.sensitive || !d.sensitive);
  const sectionOf = (key: string) => sections.find((s) => s.section === key) ?? null;
  const isFilled = (key: string) => {
    const definition = CLIENT_SECTIONS.find((d) => d.key === key);
    return Boolean(definition && sectionFilled(definition, sectionOf(key)?.content));
  };
  const crewSections = visible.filter((d) => !d.sensitive);
  const ownerSections = visible.filter((d) => d.sensitive);
  const vaultEntries = vault ? vault.map((v) => ({ id: v.id, label: v.label })) : null;

  const header = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className={cn("rounded-full px-2.5 py-0.5 text-[13px] font-medium tabular-nums ring-1 ring-inset", missing.length ? "bg-warn/10 text-warn ring-warn/25" : "bg-ok/10 text-ok ring-ok/25")}>
        {complete} of {checklist.length}
      </span>
      {missing.length ? (
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
          Missing:
          {missing.slice(0, 5).map((m, i) => (
            <span key={m.key}>
              <Link href={m.href} className="text-foreground/90 underline-offset-4 hover:underline">{m.label.toLowerCase()}</Link>
              {i < Math.min(missing.length, 5) - 1 ? "," : missing.length > 5 ? ` and ${missing.length - 5} more` : ""}
            </span>
          ))}
        </span>
      ) : (
        <span className="text-[13px] text-muted-foreground">Everything a new person needs is here.</span>
      )}
      <GuideLayoutSwitch value={layout} className="ml-auto" />
    </div>
  );

  const ownersZone = ownerSections.length ? (
    <section id="owners" className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-dashed border-line-strong bg-[repeating-linear-gradient(135deg,var(--color-fill-subtle)_0_10px,transparent_10px_20px)] p-3 md:p-4">
      <h2 className="flex items-center gap-2 px-1 text-sm font-medium">
        <Lock className="size-3.5 text-muted-foreground" aria-hidden />
        Owners only
        <span className="font-normal text-muted-foreground">Hidden from crew without Vault access</span>
      </h2>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {ownerSections.map((d) => <IntakeSectionCard key={d.key} clientId={id} definition={d} section={sectionOf(d.key)} />)}
      </div>
    </section>
  ) : null;

  if (layout === "index") {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <GuideIndex
          items={[
            { id: "rules", label: "Rules", done: rules.length > 0, count: rules.length },
            { id: "people", label: "People & channels", done: contacts.some((c) => c.isPrimary) },
            { id: "brand", label: "Brand", done: checklist.filter((c) => ["logo", "colors", "fonts", "voice"].includes(c.key)).every((c) => c.done) },
            ...crewSections.map((d) => ({ id: d.key, label: d.title, done: isFilled(d.key) })),
            ...(ownerSections.length ? [{ id: "owners", label: "Owners only", done: true, locked: true }] : []),
          ]}
        >
          <div id="rules" className="scroll-mt-24"><RulesCard clientId={id} rules={rules} /></div>
          <div id="people" className="grid scroll-mt-24 items-start gap-4 md:grid-cols-2">
            <ContactsCard clientId={id} contacts={contacts} />
            <ChannelsCard clientId={id} channels={channels} vaultEntries={vaultEntries} />
          </div>
          <div id="brand" className="scroll-mt-24"><BrandKitView clientId={id} brand={brand} /></div>
          {crewSections.map((d) => <IntakeSectionCard key={d.key} clientId={id} definition={d} section={sectionOf(d.key)} />)}
          {ownersZone}
        </GuideIndex>
      </div>
    );
  }

  const filledCrew = crewSections.filter((d) => isFilled(d.key));
  const emptyCrew = crewSections.filter((d) => !isFilled(d.key));
  return (
    <div className="flex flex-col gap-4">
      {header}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div id="rules" className="scroll-mt-24"><RulesCard clientId={id} rules={rules} /></div>
        <div id="people" className="flex scroll-mt-24 flex-col gap-4">
          <ContactsCard clientId={id} contacts={contacts} />
          <ChannelsCard clientId={id} channels={channels} vaultEntries={vaultEntries} />
        </div>
      </div>
      <div id="brand" className="scroll-mt-24"><BrandKitView clientId={id} brand={brand} split /></div>
      {filledCrew.length ? (
        // Columns rather than a grid: cards of different heights pack without gaps.
        <div className="columns-1 gap-4 md:columns-2 xl:columns-3">
          {filledCrew.map((d) => (
            <div key={d.key} className="mb-4 break-inside-avoid">
              <IntakeSectionCard clientId={id} definition={d} section={sectionOf(d.key)} />
            </div>
          ))}
        </div>
      ) : null}
      {emptyCrew.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 py-2.5">
          <span className="mr-1 text-[13px] text-muted-foreground">Not filled yet</span>
          {emptyCrew.map((d) => <IntakeSectionCard key={d.key} clientId={id} definition={d} section={sectionOf(d.key)} emptyAs="chip" />)}
        </div>
      ) : null}
      {ownersZone}
    </div>
  );
}
