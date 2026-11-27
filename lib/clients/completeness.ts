import { brandFilled, type BrandKit } from "@/lib/clients/brand";
import type { ClientChannel, ClientContact, ClientRule, ClientService } from "@/lib/clients/model";
import { SECTION_BY_KEY, sectionFilled } from "@/lib/clients/sections";
import type { ClientSection, CrewMember } from "@/lib/clients/types";

export interface GuideCheck {
  key: string;
  label: string;
  done: boolean;
  /** Where to fill it in. */
  href: string;
}

/**
 * What a new person on the crew needs before starting: the brand, the
 * business and audience, who to talk to, the rules, the work and a lead.
 * One list, used by the Overview and the Guide so both count the same.
 */
export function guideChecklist(input: {
  base: string;
  kit: BrandKit;
  sections: Pick<ClientSection, "section" | "content">[];
  contacts: ClientContact[];
  channels: ClientChannel[];
  rules: ClientRule[];
  services: ClientService[];
  crew: Pick<CrewMember, "crewRole">[];
}): GuideCheck[] {
  const { base, kit, sections, contacts, channels, rules, services, crew } = input;
  const brand = brandFilled(kit);
  const filled = (key: string) => {
    const definition = SECTION_BY_KEY.get(key);
    return Boolean(definition && sectionFilled(definition, sections.find((s) => s.section === key)?.content));
  };
  const guide = `${base}/guide`;
  return [
    { key: "logo", label: "Logo", done: brand.logo, href: `${guide}#brand` },
    { key: "colors", label: "Colours", done: brand.colors, href: `${guide}#brand` },
    { key: "fonts", label: "Fonts", done: brand.fonts, href: `${guide}#brand` },
    { key: "voice", label: "Voice and tone", done: brand.voice, href: `${guide}#brand` },
    { key: "business", label: "The business", done: filled("business"), href: `${guide}#business` },
    { key: "audience", label: "Audience", done: filled("audience"), href: `${guide}#audience` },
    { key: "contact", label: "Main contact", done: contacts.some((c) => c.isPrimary), href: `${guide}#people` },
    { key: "channels", label: "Channels", done: channels.length > 0, href: `${guide}#people` },
    { key: "rules", label: "Rules", done: rules.length > 0, href: `${guide}#rules` },
    { key: "work", label: "Service with a plan", done: services.some((s) => s.status === "active" && s.plans.some((p) => p.active)), href: `${base}/work` },
    { key: "lead", label: "Crew lead", done: crew.some((m) => m.crewRole === "lead"), href: base },
  ];
}
