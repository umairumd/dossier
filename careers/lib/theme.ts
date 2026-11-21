// The site's look, as set in Dossier (Hiring → Careers site) and sent with
// the open roles, already checked there. This file turns it into CSS.
// It mirrors lib/hiring/site.ts in Dossier: keep the two in step.

export const FONTS = {
  "plus-jakarta-sans": { family: "Plus Jakarta Sans", google: "Plus+Jakarta+Sans:wght@400;500;600;700;800", serif: false },
  inter: { family: "Inter", google: "Inter:wght@400;500;600;700", serif: false },
  manrope: { family: "Manrope", google: "Manrope:wght@400;500;600;700;800", serif: false },
  "dm-sans": { family: "DM Sans", google: "DM+Sans:wght@400;500;600;700", serif: false },
  poppins: { family: "Poppins", google: "Poppins:wght@400;500;600;700", serif: false },
  geist: { family: "Geist", google: "Geist:wght@400;500;600;700", serif: false },
  "dm-serif-display": { family: "DM Serif Display", google: "DM+Serif+Display:ital@0;1", serif: true },
  "instrument-serif": { family: "Instrument Serif", google: "Instrument+Serif:ital@0;1", serif: true },
  "playfair-display": { family: "Playfair Display", google: "Playfair+Display:ital,wght@0,500;0,700;1,500", serif: true },
} as const;

export type FontKey = keyof typeof FONTS;

export interface Site {
  brandName: string;
  /** For the coloured top band. */
  logoUrl: string | null;
  /** For white pages. */
  logoOnLightUrl: string | null;
  mainSiteUrl: string | null;
  colors: { primary: string; onPrimary: string; background: string; surface: string; text: string; muted: string; heroFrom: string; heroTo: string; onHero: string };
  fonts: { heading: FontKey; body: FontKey; accent: FontKey };
  hero: { eyebrow: string; headline: string; accent: string; intro: string };
  pages: { remote: { eyebrow: string; headline: string; intro: string }; onsite: { eyebrow: string; headline: string; intro: string } };
  perksTitle: string;
  perks: { title: string; text: string }[];
  links: { label: string; url: string }[];
  contactEmail: string | null;
  seo: { title: string; description: string };
  /** Every other word on the site, edited in Dossier. */
  copy: Copy;
}

/** The site's words when Dossier sends none (same as Dossier's defaults in lib/hiring/site.ts). */
export const DEFAULT_COPY = {
  careersTag: "Careers",
  navRemote: "Remote",
  navOnsite: "On-site",
  ctaRoles: "See {count} open {roles}",
  ctaRemote: "Remote roles",
  rolesTitle: "Open roles",
  rolesIntro: "Full-time jobs and internships. Applying takes about five minutes.",
  groupOnsite: "At our office",
  groupRemote: "Remote",
  noRoles: "No open roles right now. New ones appear as soon as they're published.",
  remoteListTitle: "Remote roles",
  onsiteListTitle: "Roles at our office",
  listCta: "See {count} open {roles}",
  toOnsite: "Office roles",
  toRemote: "Remote roles",
  allRoles: "All roles",
  applyLabel: "Apply",
  applyBy: "Apply by {date}",
  paused: "This role isn't taking applications right now. Check back soon, or see the other open roles.",
  firstStep: "About you",
  nextButton: "Next",
  backButton: "Back",
  sendButton: "Send application",
  dropFile: "Choose a file or drop it here",
  fileTypes: "PDF, Word (.docx), JPG or PNG, up to 10 MB",
  formNote: "We use your details only to review your application. You'll get a confirmation email.",
  thanksTitle: "Application received",
  thanksMessage: "Thanks for applying for {role}. We've sent a confirmation to your email.",
  thanksAgain: "We already have your application for this role, so there's nothing more to do.",
  thanksStep1: "Our team reads every application.",
  thanksStep2: "If you're shortlisted, we'll contact you on WhatsApp or by email.",
  thanksStep3: "",
  thanksButton: "See other roles",
  footerNote: "We use your details only to review your application.",
};

export type CopyKey = keyof typeof DEFAULT_COPY;
export type Copy = Record<CopyKey, string>;

/** A piece of the site's words, placeholders like {count} filled in; {roles} follows {count}. Missing keys fall back to the defaults. */
export function t(site: Site, key: CopyKey, given: Record<string, string | number> = {}): string {
  const text = site.copy?.[key] ?? DEFAULT_COPY[key];
  const values = typeof given.count === "number" && !("roles" in given) ? { ...given, roles: given.count === 1 ? "role" : "roles" } : given;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

/** Used only when Dossier can't be reached: a plain, readable look. */
export const FALLBACK_SITE: Site = {
  brandName: "Careers",
  logoUrl: null,
  logoOnLightUrl: null,
  mainSiteUrl: null,
  colors: { primary: "#0277B5", onPrimary: "#FFFFFF", background: "#FFFFFF", surface: "#EEF6FB", text: "#1C1D1F", muted: "#555855", heroFrom: "#1A8FCC", heroTo: "#044C74", onHero: "#FFFFFF" },
  fonts: { heading: "plus-jakarta-sans", body: "inter", accent: "dm-serif-display" },
  hero: { eyebrow: "Careers", headline: "Work with us", accent: "", intro: "Open roles below. Applying takes a few minutes and needs no account." },
  pages: {
    remote: { eyebrow: "Remote roles", headline: "Work with us from anywhere", intro: "Pick a role to apply; it takes about five minutes." },
    onsite: { eyebrow: "At our office", headline: "Join the team in person", intro: "Pick a role to apply; it takes about five minutes." },
  },
  perksTitle: "",
  perks: [],
  links: [],
  contactEmail: null,
  seo: { title: "Careers", description: "Open roles and how to apply." },
  copy: DEFAULT_COPY,
};

const known = (key: string): FontKey => (key in FONTS ? (key as FontKey) : "inter");

export function cssVars(site: Site): Record<string, string> {
  const stack = (key: FontKey) => `"${FONTS[known(key)].family}", ${FONTS[known(key)].serif ? "Georgia, serif" : "system-ui, sans-serif"}`;
  return {
    "--primary": site.colors.primary,
    "--on-primary": site.colors.onPrimary,
    "--bg": site.colors.background,
    "--surface": site.colors.surface,
    "--fg": site.colors.text,
    "--muted": site.colors.muted,
    "--hero-from": site.colors.heroFrom,
    "--hero-to": site.colors.heroTo,
    "--on-hero": site.colors.onHero,
    "--font-heading": stack(site.fonts.heading),
    "--font-body": stack(site.fonts.body),
    "--font-accent": stack(site.fonts.accent),
  };
}

export function fontsHref(site: Site): string {
  const families = [...new Set([site.fonts.heading, site.fonts.body, site.fonts.accent].map(known))].map((key) => `family=${FONTS[key].google}`);
  return `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
}
