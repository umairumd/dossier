import type { PositionType } from "./schema";

// Public addresses on the careers site. NEXT_PUBLIC_CAREERS_URL is the
// careers site's address, e.g. https://careers.inomadigital.com. Every role
// has a page at /<link name>. Two optional settings in the address:
//
//   ?position=internship   starts the form on that position (skips the choice)
//   ?source=linkedin       records where the applicant came from (skips "How did you hear about us?")
//
// so one role can be shared as an internship post on LinkedIn and a job post
// on Facebook, each with its own link.

export const LINK_SOURCES = ["linkedin", "facebook", "instagram", "whatsapp", "indeed", "rozee", "referral", "website"] as const;

export function careersBase(): string | null {
  const base = (process.env.NEXT_PUBLIC_CAREERS_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(base) ? base : null;
}

/** The path and settings, without the site's address: "/video-editor?position=internship". */
export function careersPath(slug: string, options: { position?: PositionType | null; source?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (options.position) params.set("position", options.position);
  if (options.source) params.set("source", options.source);
  const query = params.toString();
  return `/${slug}${query ? `?${query}` : ""}`;
}

/** The full link on the careers site at `base` (from careersUrlFor on the server); null without one. */
export function careersLink(
  base: string | null,
  slug: string,
  options: { position?: PositionType | null; source?: string | null } = {},
): string | null {
  return base ? `${base}${careersPath(slug, options)}` : null;
}
