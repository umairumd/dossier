// The careers site's look and words, as set in Dossier (Hiring → Careers
// site). Pure, so scripts/check-rules.ts checks it and the careers site can
// rely on what it receives: everything is normalised to safe values here.
// careers/lib/theme.ts turns the same settings into CSS; keep the two in step.

export const SITE_FONTS = {
  "plus-jakarta-sans": { family: "Plus Jakarta Sans", google: "Plus+Jakarta+Sans:wght@400;500;600;700;800", kind: "sans" },
  inter: { family: "Inter", google: "Inter:wght@400;500;600;700", kind: "sans" },
  manrope: { family: "Manrope", google: "Manrope:wght@400;500;600;700;800", kind: "sans" },
  "dm-sans": { family: "DM Sans", google: "DM+Sans:wght@400;500;600;700", kind: "sans" },
  poppins: { family: "Poppins", google: "Poppins:wght@400;500;600;700", kind: "sans" },
  geist: { family: "Geist", google: "Geist:wght@400;500;600;700", kind: "sans" },
  "dm-serif-display": { family: "DM Serif Display", google: "DM+Serif+Display:ital@0;1", kind: "serif" },
  "instrument-serif": { family: "Instrument Serif", google: "Instrument+Serif:ital@0;1", kind: "serif" },
  "playfair-display": { family: "Playfair Display", google: "Playfair+Display:ital,wght@0,500;0,700;1,500", kind: "serif" },
} as const;

export type SiteFont = keyof typeof SITE_FONTS;

/**
 * Every other word on the site, with its default. The editor shows them by
 * group; the site reads them by key. "{count}", "{role}" and "{date}" are
 * filled in where the text is used. Optional ones may be left empty to hide them.
 */
export const SITE_COPY = [
  { group: "header", key: "careersTag", label: "Word next to the logo", text: "Careers", max: 30, optional: true },
  { group: "header", key: "navRemote", label: "Link to remote roles", text: "Remote", max: 30 },
  { group: "header", key: "navOnsite", label: "Link to office roles", text: "On-site", max: 30 },
  { group: "home", key: "ctaRoles", label: "Main button", text: "See {count} open {roles}", max: 40, optional: true, hint: "{count} becomes the number of open roles, {roles} \"role\" or \"roles\". Leave empty to hide the button." },
  { group: "home", key: "ctaRemote", label: "Second button", text: "Remote roles", max: 40, optional: true },
  { group: "home", key: "rolesTitle", label: "Roles heading", text: "Open roles", max: 60 },
  { group: "home", key: "rolesIntro", label: "Under the roles heading", text: "Full-time jobs and internships. Applying takes about five minutes.", max: 200, optional: true },
  { group: "home", key: "groupOnsite", label: "Label above office roles", text: "At our office", max: 40 },
  { group: "home", key: "groupRemote", label: "Label above remote roles", text: "Remote", max: 40 },
  { group: "home", key: "noRoles", label: "When no role is open", text: "No open roles right now. New ones appear as soon as they're published.", max: 200, long: true },
  { group: "lists", key: "remoteListTitle", label: "Heading above remote roles", text: "Remote roles", max: 60 },
  { group: "lists", key: "onsiteListTitle", label: "Heading above office roles", text: "Roles at our office", max: 60 },
  { group: "lists", key: "listCta", label: "Main button", text: "See {count} open {roles}", max: 40, optional: true, hint: "On both pages. {count} becomes the number of roles, {roles} \"role\" or \"roles\". Leave empty to hide it." },
  { group: "lists", key: "toOnsite", label: "Button on /remote to office roles", text: "Office roles", max: 40, optional: true, hint: "Leave empty to hide it." },
  { group: "lists", key: "toRemote", label: "Button on /onsite to remote roles", text: "Remote roles", max: 40, optional: true, hint: "Leave empty to hide it." },
  { group: "role", key: "allRoles", label: "Back link above a role", text: "All roles", max: 30 },
  { group: "role", key: "applyLabel", label: "Apply link on each role", text: "Apply", max: 20 },
  { group: "role", key: "applyBy", label: "Closing date", text: "Apply by {date}", max: 40, hint: "{date} becomes the closing date." },
  { group: "role", key: "paused", label: "When a role is paused", text: "This role isn't taking applications right now. Check back soon, or see the other open roles.", max: 240, long: true },
  { group: "form", key: "firstStep", label: "First step's title", text: "About you", max: 40 },
  { group: "form", key: "nextButton", label: "Next button", text: "Next", max: 20 },
  { group: "form", key: "backButton", label: "Back button", text: "Back", max: 20 },
  { group: "form", key: "sendButton", label: "Send button", text: "Send application", max: 30 },
  { group: "form", key: "dropFile", label: "File box", text: "Choose a file or drop it here", max: 60 },
  { group: "form", key: "fileTypes", label: "Under the file box", text: "PDF, Word (.docx), JPG or PNG, up to 10 MB", max: 80 },
  { group: "form", key: "formNote", label: "Under the last step", text: "We use your details only to review your application. You'll get a confirmation email.", max: 240, long: true, optional: true },
  { group: "thanks", key: "thanksTitle", label: "Title", text: "Application received", max: 60 },
  { group: "thanks", key: "thanksMessage", label: "Message", text: "Thanks for applying for {role}. We've sent a confirmation to your email.", max: 240, long: true, hint: "{role} becomes the role's name." },
  { group: "thanks", key: "thanksAgain", label: "When they've already applied", text: "We already have your application for this role, so there's nothing more to do.", max: 240, long: true },
  { group: "thanks", key: "thanksStep1", label: "What happens next, 1", text: "Our team reads every application.", max: 160, optional: true },
  { group: "thanks", key: "thanksStep2", label: "What happens next, 2", text: "If you're shortlisted, we'll contact you on WhatsApp or by email.", max: 160, optional: true },
  { group: "thanks", key: "thanksStep3", label: "What happens next, 3", text: "", max: 160, optional: true },
  { group: "thanks", key: "thanksButton", label: "Button", text: "See other roles", max: 40 },
  { group: "footer", key: "footerNote", label: "Footer line", text: "We use your details only to review your application.", max: 200, optional: true },
] as const satisfies readonly { group: string; key: string; label: string; text: string; max: number; long?: boolean; optional?: boolean; hint?: string }[];

export type SiteCopyKey = (typeof SITE_COPY)[number]["key"];
export type SiteCopy = Record<SiteCopyKey, string>;

export const DEFAULT_COPY = Object.fromEntries(SITE_COPY.map((item) => [item.key, item.text])) as SiteCopy;

/** A piece of the site's words with its placeholders filled in; {roles} follows {count} ("1 role", "3 roles"). */
export function copyText(copy: SiteCopy, key: SiteCopyKey, given: Record<string, string | number> = {}): string {
  const values = typeof given.count === "number" && !("roles" in given) ? { ...given, roles: given.count === 1 ? "role" : "roles" } : given;
  return copy[key].replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

export interface SitePerk {
  title: string;
  text: string;
}

export interface SitePage {
  eyebrow: string;
  headline: string;
  intro: string;
}

export interface SiteLink {
  label: string;
  url: string;
}

export interface SiteSettings {
  brandName: string;
  /**
   * The logo for the coloured top band (often the white one): an uploaded
   * picture ("file:<id>") or an https address. Without one the name shows.
   */
  logoUrl: string | null;
  /** The logo for white pages (often the coloured one), the same way. */
  logoOnLightUrl: string | null;
  mainSiteUrl: string | null;
  colors: {
    /** Buttons, links, highlights. */
    primary: string;
    /** Text on primary-coloured buttons. */
    onPrimary: string;
    background: string;
    /** Cards and soft panels. */
    surface: string;
    text: string;
    muted: string;
    /** The home page's top band, as a gradient from one colour to the other. */
    heroFrom: string;
    heroTo: string;
    /** Text on the top band. */
    onHero: string;
  };
  fonts: { heading: SiteFont; body: SiteFont; accent: SiteFont };
  hero: { eyebrow: string; headline: string; accent: string; intro: string };
  /** The top band of /remote and /onsite, for campaigns that advertise one kind of role. */
  pages: { remote: SitePage; onsite: SitePage };
  perksTitle: string;
  perks: SitePerk[];
  links: SiteLink[];
  contactEmail: string | null;
  seo: { title: string; description: string };
  copy: SiteCopy;
}

/** The starting point, taken from inomadigital.com: its blue, Plus Jakarta Sans headings, Inter text and a serif accent. */
export const DEFAULT_SITE: SiteSettings = {
  brandName: "Inoma Digital",
  logoUrl: null,
  logoOnLightUrl: null,
  mainSiteUrl: "https://www.inomadigital.com",
  colors: {
    primary: "#0277B5",
    onPrimary: "#FFFFFF",
    background: "#FFFFFF",
    surface: "#EEF6FB",
    text: "#1C1D1F",
    muted: "#555855",
    heroFrom: "#1A8FCC",
    heroTo: "#044C74",
    onHero: "#FFFFFF",
  },
  fonts: { heading: "plus-jakarta-sans", body: "inter", accent: "dm-serif-display" },
  hero: {
    eyebrow: "Careers",
    headline: "Work with Inoma Digital",
    accent: "Full-time roles & internships",
    intro: "We're a full-service digital marketing and growth agency. Pick a role below: applying takes about five minutes and needs no account.",
  },
  pages: {
    remote: { eyebrow: "Remote roles", headline: "Work with us from anywhere", intro: "Remote roles with the same team, the same clients and the same standards. Pick a role to apply; it takes about five minutes." },
    onsite: { eyebrow: "At our office", headline: "Join the team in person", intro: "Full-time roles and internships at our office in Okara, working side by side with the team. Pick a role to apply." },
  },
  perksTitle: "Why work with us",
  perks: [
    { title: "Real client work", text: "Campaigns, websites and content for brands across many industries, from your first weeks." },
    { title: "Clear feedback", text: "Your work is reviewed, so you always know what to improve next." },
    { title: "Office or remote", text: "Roles at our office in Okara and remote roles you can do from anywhere." },
  ],
  links: [{ label: "Our website", url: "https://www.inomadigital.com" }],
  contactEmail: null,
  seo: { title: "Careers at Inoma Digital", description: "Open roles and internships at Inoma Digital. Apply in a few minutes." },
  copy: DEFAULT_COPY,
};

export const SITE_LIMITS = { perks: 6, links: 6, headline: 80, accent: 80, eyebrow: 40, intro: 400, perkTitle: 60, perkText: 240, label: 40, seoTitle: 70, seoDescription: 160 } as const;

const HEX = /^#[0-9a-f]{6}$/i;

function text(value: unknown, max: number, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const clean = value.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return clean;
}

const FILE_REF = /^file:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An uploaded picture ("file:<id>") or an https address, or null. */
export function safeImage(value: unknown): string | null {
  if (typeof value === "string" && FILE_REF.test(value.trim())) return value.trim().toLowerCase();
  return safeUrl(value);
}

/** The id of an uploaded picture, when the value is one. */
export function imageFileId(value: string | null): string | null {
  return value && FILE_REF.test(value) ? value.slice(5) : null;
}

/** An https address, or null. Nothing else ever reaches an href or src. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function color(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value.trim()) ? value.trim().toUpperCase() : fallback;
}

function font(value: unknown, fallback: SiteFont): SiteFont {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SITE_FONTS, value) ? (value as SiteFont) : fallback;
}

/** Any stored or submitted value, made complete and safe, with the defaults filling gaps. */
export function normalizeSite(input: unknown): SiteSettings {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const c = raw.colors && typeof raw.colors === "object" ? (raw.colors as Record<string, unknown>) : {};
  const f = raw.fonts && typeof raw.fonts === "object" ? (raw.fonts as Record<string, unknown>) : {};
  const h = raw.hero && typeof raw.hero === "object" ? (raw.hero as Record<string, unknown>) : {};
  const s = raw.seo && typeof raw.seo === "object" ? (raw.seo as Record<string, unknown>) : {};
  const pg = raw.pages && typeof raw.pages === "object" ? (raw.pages as Record<string, unknown>) : {};
  const copyIn = raw.copy && typeof raw.copy === "object" ? (raw.copy as Record<string, unknown>) : {};
  const page = (value: unknown, fallback: SitePage): SitePage => {
    const p = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    return {
      eyebrow: text(p.eyebrow, SITE_LIMITS.eyebrow, fallback.eyebrow),
      headline: text(p.headline, SITE_LIMITS.headline, fallback.headline) || fallback.headline,
      intro: text(p.intro, SITE_LIMITS.intro, fallback.intro),
    };
  };
  const d = DEFAULT_SITE;
  const email = typeof raw.contactEmail === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.contactEmail.trim()) ? raw.contactEmail.trim().slice(0, 254) : null;
  return {
    brandName: text(raw.brandName, 60, d.brandName) || d.brandName,
    logoUrl: safeImage(raw.logoUrl),
    logoOnLightUrl: safeImage(raw.logoOnLightUrl),
    mainSiteUrl: raw.mainSiteUrl === undefined ? d.mainSiteUrl : safeUrl(raw.mainSiteUrl),
    colors: {
      primary: color(c.primary, d.colors.primary),
      onPrimary: color(c.onPrimary, d.colors.onPrimary),
      background: color(c.background, d.colors.background),
      surface: color(c.surface, d.colors.surface),
      text: color(c.text, d.colors.text),
      muted: color(c.muted, d.colors.muted),
      heroFrom: color(c.heroFrom, d.colors.heroFrom),
      heroTo: color(c.heroTo, d.colors.heroTo),
      onHero: color(c.onHero, d.colors.onHero),
    },
    fonts: { heading: font(f.heading, d.fonts.heading), body: font(f.body, d.fonts.body), accent: font(f.accent, d.fonts.accent) },
    hero: {
      eyebrow: text(h.eyebrow, SITE_LIMITS.eyebrow, d.hero.eyebrow),
      headline: text(h.headline, SITE_LIMITS.headline, d.hero.headline) || d.hero.headline,
      accent: text(h.accent, SITE_LIMITS.accent, d.hero.accent),
      intro: text(h.intro, SITE_LIMITS.intro, d.hero.intro),
    },
    pages: { remote: page(pg.remote, d.pages.remote), onsite: page(pg.onsite, d.pages.onsite) },
    perksTitle: text(raw.perksTitle, 60, d.perksTitle),
    perks: Array.isArray(raw.perks)
      ? raw.perks
          .map((perk) => {
            const p = perk && typeof perk === "object" ? (perk as Record<string, unknown>) : {};
            return { title: text(p.title, SITE_LIMITS.perkTitle, ""), text: text(p.text, SITE_LIMITS.perkText, "") };
          })
          .filter((perk) => perk.title)
          .slice(0, SITE_LIMITS.perks)
      : d.perks,
    links: Array.isArray(raw.links)
      ? raw.links
          .map((link) => {
            const l = link && typeof link === "object" ? (link as Record<string, unknown>) : {};
            return { label: text(l.label, SITE_LIMITS.label, ""), url: safeUrl(l.url) ?? "" };
          })
          .filter((link) => link.label && link.url)
          .slice(0, SITE_LIMITS.links)
      : d.links,
    contactEmail: email,
    seo: {
      title: text(s.title, SITE_LIMITS.seoTitle, d.seo.title) || d.seo.title,
      description: text(s.description, SITE_LIMITS.seoDescription, d.seo.description),
    },
    copy: Object.fromEntries(
      SITE_COPY.map((item) => {
        let given = text(copyIn[item.key], item.max, item.text);
        // Saved before {roles} existed: "See 1 open roles".
        if (item.key === "ctaRoles" && given === "See {count} open roles") given = item.text;
        // Buttons and headings can't be blank; the optional lines can, to hide them.
        return [item.key, given || ("optional" in item && item.optional ? "" : item.text)];
      }),
    ) as SiteCopy,
  };
}

/** The settings as CSS custom properties. careers/lib/theme.ts does the same on the site. */
export function siteCssVars(site: SiteSettings): Record<string, string> {
  const stack = (key: SiteFont) => `"${SITE_FONTS[key].family}", ${SITE_FONTS[key].kind === "serif" ? "Georgia, serif" : "system-ui, sans-serif"}`;
  return {
    "--site-primary": site.colors.primary,
    "--site-on-primary": site.colors.onPrimary,
    "--site-bg": site.colors.background,
    "--site-surface": site.colors.surface,
    "--site-text": site.colors.text,
    "--site-muted": site.colors.muted,
    "--site-hero-from": site.colors.heroFrom,
    "--site-hero-to": site.colors.heroTo,
    "--site-on-hero": site.colors.onHero,
    "--site-font-heading": stack(site.fonts.heading),
    "--site-font-body": stack(site.fonts.body),
    "--site-font-accent": stack(site.fonts.accent),
  };
}

/** One Google Fonts stylesheet for the three chosen fonts. */
export function siteFontsHref(site: SiteSettings): string {
  const families = [...new Set([site.fonts.heading, site.fonts.body, site.fonts.accent])].map((key) => `family=${SITE_FONTS[key].google}`);
  return `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
}

/** WCAG contrast between two colours, 1 to 21. Below 4.5 small text is hard to read. */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Where a logo is shown from: an uploaded one through Dossier's public picture address, a link as given. */
export function siteImageSrc(value: string | null, dossierBase = ""): string | null {
  const fileId = imageFileId(value);
  return fileId ? `${dossierBase.replace(/\/+$/, "")}/api/public/site-asset/${fileId}` : value;
}
