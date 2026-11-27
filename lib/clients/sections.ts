/**
 * The intake: what the agency keeps about a client, in sections. Each
 * section is a card on the client's Intake tab; every save is a version.
 * Fields are plain so the same definition drives the editor, the read view
 * and the text the AI drafts from.
 */
export type SectionField =
  | { key: string; label: string; kind: "text"; placeholder?: string }
  | { key: string; label: string; kind: "textarea"; placeholder?: string; rows?: number }
  | { key: string; label: string; kind: "url"; placeholder?: string }
  | { key: string; label: string; kind: "list"; placeholder?: string; hint?: string }
  | { key: string; label: string; kind: "choice"; options: { value: string; label: string }[] };

export interface SectionDefinition {
  key: string;
  title: string;
  description: string;
  /** Owners, admins and crew members with the Vault switch only. */
  sensitive?: boolean;
  /** The card while nothing is filled in: what is missing and the button that starts it. */
  empty: { title: string; text: string; action: string };
  fields: SectionField[];
}

export const CLIENT_SECTIONS: SectionDefinition[] = [
  {
    key: "business",
    title: "Business & brand",
    description: "What the client does, who they are and how they talk.",
    empty: { title: "No business profile yet", text: "Capture what they sell, who they are and how they sound.", action: "Set up the business" },
    fields: [
      { key: "about", label: "About the business", kind: "textarea", rows: 4, placeholder: "What they sell, to whom, since when…" },
      { key: "industry", label: "Industry", kind: "text" },
      { key: "mission", label: "Mission and values", kind: "textarea", rows: 3 },
      { key: "tone", label: "Brand voice", kind: "textarea", rows: 2, placeholder: "Formal, playful, premium…" },
      { key: "usp", label: "What sets them apart", kind: "list", placeholder: "One point per line" },
    ],
  },
  {
    key: "engagement",
    title: "Services & engagement",
    description: "What we do for them, how often, and what done looks like.",
    empty: { title: "No engagement set yet", text: "Define what we deliver, how often, and what done looks like.", action: "Set up the engagement" },
    fields: [
      { key: "services", label: "Services", kind: "list", placeholder: "Social media management, SEO…" },
      { key: "deliverables", label: "Monthly deliverables", kind: "list", placeholder: "12 posts, 4 reels, 1 blog…" },
      { key: "scope_notes", label: "Scope notes", kind: "textarea", rows: 3, placeholder: "What is in, what is out" },
      { key: "reporting", label: "Reporting cadence", kind: "choice", options: [
        { value: "weekly", label: "Weekly" }, { value: "fortnightly", label: "Fortnightly" }, { value: "monthly", label: "Monthly" }, { value: "none", label: "None" },
      ] },
    ],
  },
  {
    key: "audience",
    title: "Target audience",
    description: "Who the client wants to reach and what moves them.",
    empty: { title: "No audience defined yet", text: "Define who they want to reach and what moves them.", action: "Define the audience" },
    fields: [
      { key: "segments", label: "Audience segments", kind: "list", placeholder: "One segment per line" },
      { key: "pains", label: "Pain points", kind: "list" },
      { key: "goals", label: "What they want", kind: "list" },
      { key: "geography", label: "Markets / geography", kind: "text" },
    ],
  },
  {
    key: "competitors",
    title: "Competitors & market",
    description: "Who else is in the room, and how the client compares.",
    empty: { title: "No competitors added yet", text: "List who else is in the room and how the client compares.", action: "Add competitors" },
    fields: [
      { key: "competitors", label: "Competitors", kind: "list", placeholder: "Name — what they do well" },
      { key: "positioning", label: "Positioning", kind: "textarea", rows: 3 },
      { key: "market_notes", label: "Market notes", kind: "textarea", rows: 3 },
    ],
  },
  {
    key: "visual",
    title: "Visual brand",
    description: "Logo, colours, type and the dos and don'ts.",
    empty: { title: "No visual brand yet", text: "Keep the colours, type, assets and the dos and don'ts in one place.", action: "Set up the visual brand" },
    fields: [
      { key: "colors", label: "Colours", kind: "list", placeholder: "#1A1A1A — primary" },
      { key: "fonts", label: "Typography", kind: "list" },
      { key: "assets_url", label: "Brand assets link", kind: "url" },
      { key: "dos_donts", label: "Do and don't", kind: "textarea", rows: 3 },
    ],
  },
  {
    key: "social",
    title: "Social profiles",
    description: "Where the client lives online.",
    empty: { title: "No profiles yet", text: "Link the client's accounts so everyone works from the right ones.", action: "Add profiles" },
    fields: [
      { key: "instagram", label: "Instagram", kind: "url" },
      { key: "facebook", label: "Facebook", kind: "url" },
      { key: "linkedin", label: "LinkedIn", kind: "url" },
      { key: "tiktok", label: "TikTok", kind: "url" },
      { key: "youtube", label: "YouTube", kind: "url" },
      { key: "other", label: "Other", kind: "list", placeholder: "Platform — link" },
    ],
  },
  {
    key: "content",
    title: "Content & marketing direction",
    description: "Themes, pillars, campaigns and what has worked before.",
    empty: { title: "No content direction yet", text: "Write down the pillars, campaigns and what has worked before.", action: "Set the direction" },
    fields: [
      { key: "pillars", label: "Content pillars", kind: "list" },
      { key: "campaigns", label: "Campaigns in mind", kind: "list" },
      { key: "worked", label: "What has worked", kind: "textarea", rows: 3 },
      { key: "avoid", label: "What to avoid", kind: "textarea", rows: 2 },
    ],
  },
  {
    key: "technical",
    title: "Technical & platforms",
    description: "Website, hosting, tools and who holds the keys.",
    empty: { title: "No platforms noted yet", text: "Note the website, hosting, tools and who holds the keys.", action: "Add platforms" },
    fields: [
      { key: "website_platform", label: "Website platform", kind: "text", placeholder: "WordPress, Shopify…" },
      { key: "hosting", label: "Hosting / domain", kind: "text" },
      { key: "tools", label: "Tools in use", kind: "list", placeholder: "Meta Business Suite, GA4…" },
      { key: "integrations", label: "Integrations and access notes", kind: "textarea", rows: 3 },
    ],
  },
  {
    key: "pricing",
    title: "Pricing & commercials",
    description: "What they pay, for what, and the terms. Owners, admins and crew members with Vault.",
    empty: { title: "No pricing set yet", text: "Record what they pay, for what, and on which terms.", action: "Set up pricing" },
    sensitive: true,
    fields: [
      { key: "retainer", label: "Retainer / fee", kind: "text", placeholder: "PKR 150,000 / month" },
      { key: "billing_cycle", label: "Billing cycle", kind: "choice", options: [
        { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "project", label: "Per project" },
      ] },
      { key: "terms", label: "Payment terms", kind: "text", placeholder: "Net 15" },
      { key: "commercial_notes", label: "Notes", kind: "textarea", rows: 3 },
    ],
  },
  {
    key: "internal",
    title: "Internal notes",
    description: "Things the team should know that the client never sees.",
    empty: { title: "No internal notes yet", text: "What the team should know that the client never sees.", action: "Add notes" },
    sensitive: true,
    fields: [
      { key: "notes", label: "Notes", kind: "textarea", rows: 6 },
      { key: "contacts", label: "Other contacts", kind: "list", placeholder: "Name — role — email" },
    ],
  },
];

export const SECTION_BY_KEY = new Map(CLIENT_SECTIONS.map((section) => [section.key, section]));

export function isSectionKey(value: string): boolean {
  return SECTION_BY_KEY.has(value);
}

/** How much of a section is filled, for the "11 of 15" style counts. */
export function sectionFilled(definition: SectionDefinition, content: Record<string, unknown> | null | undefined): boolean {
  if (!content) return false;
  return definition.fields.some((field) => {
    const value = content[field.key];
    if (Array.isArray(value)) return value.some((item) => String(item).trim());
    return typeof value === "string" && value.trim().length > 0;
  });
}

/** Keeps only known fields with sensible values. */
export function cleanSectionContent(definition: SectionDefinition, raw: unknown): Record<string, unknown> {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const field of definition.fields) {
    const value = input[field.key];
    if (field.kind === "list") {
      const items = Array.isArray(value) ? value : typeof value === "string" ? value.split("\n") : [];
      out[field.key] = items.map((item) => String(item).trim()).filter(Boolean).slice(0, 50).map((item) => item.slice(0, 500));
    } else if (field.kind === "choice") {
      out[field.key] = field.options.some((option) => option.value === value) ? value : "";
    } else {
      out[field.key] = typeof value === "string" ? value.trim().slice(0, field.kind === "textarea" ? 5000 : 500) : "";
    }
  }
  return out;
}

/** The sections as text, for AI drafting and the overview. */
export function sectionsAsText(sections: { section: string; content: Record<string, unknown> }[], includeSensitive: boolean): string {
  const lines: string[] = [];
  for (const definition of CLIENT_SECTIONS) {
    if (definition.sensitive && !includeSensitive) continue;
    const found = sections.find((s) => s.section === definition.key);
    if (!found || !sectionFilled(definition, found.content)) continue;
    lines.push(`## ${definition.title}`);
    for (const field of definition.fields) {
      const value = found.content[field.key];
      if (Array.isArray(value) && value.length) lines.push(`${field.label}:\n${value.map((v) => `- ${v}`).join("\n")}`);
      else if (typeof value === "string" && value.trim()) {
        const label = field.kind === "choice" ? (field.options.find((o) => o.value === value)?.label ?? value) : value;
        lines.push(`${field.label}: ${label}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}
