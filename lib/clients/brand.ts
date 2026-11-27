// The brand kit: what every designer, writer and developer needs to make
// something look and sound like the client. Stored as one versioned JSON
// document (client_brand.data); this file is its schema.

export type BrandAssetKind = "logo" | "icon" | "reference" | "guide" | "template" | "other";

export interface BrandColor {
  /** #RRGGBB, upper case. */
  hex: string;
  name: string | null;
  /** primary, secondary, accent, background, text … free text, short. */
  role: string | null;
}

export interface BrandFont {
  name: string;
  /** "Headings", "Body", "Numbers" … */
  usage: string | null;
  /** Where to get it (Google Fonts, Adobe, a file). */
  url: string | null;
}

export interface BrandLink {
  label: string;
  url: string;
}

export interface BrandAsset {
  fileId: string;
  kind: BrandAssetKind;
  label: string | null;
}

export interface BrandKit {
  colors: BrandColor[];
  fonts: BrandFont[];
  voice: {
    summary: string | null;
    do: string[];
    dont: string[];
    notes: string | null;
  };
  /** Photography and illustration style. */
  imagery: string | null;
  /** Canva, Figma, Drive folders, brand guide online. */
  links: BrandLink[];
  /** Logos, references, the guide PDF: files of type client_brand. */
  assets: BrandAsset[];
}

export const BRAND_ASSET_KINDS: { key: BrandAssetKind; label: string }[] = [
  { key: "logo", label: "Logo" },
  { key: "icon", label: "Icon / mark" },
  { key: "reference", label: "Reference" },
  { key: "guide", label: "Brand guide" },
  { key: "template", label: "Template" },
  { key: "other", label: "Other" },
];

export const EMPTY_BRAND: BrandKit = {
  colors: [],
  fonts: [],
  voice: { summary: null, do: [], dont: [], notes: null },
  imagery: null,
  links: [],
  assets: [],
};

export const MAX_BRAND_ASSETS = 40;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function str(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed ? trimmed : null;
}

function url(value: unknown): string | null {
  const text = str(value, 500);
  if (!text) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const parsed = new URL(withScheme);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** "#0b5fa5", "0B5FA5", "#abc" → "#0B5FA5" / "#AABBCC"; anything else → null. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = HEX.exec(value.trim());
  if (!match) return null;
  const digits = match[1].length === 3 ? match[1].split("").map((c) => c + c).join("") : match[1];
  return `#${digits.toUpperCase()}`;
}

function list(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => str(item, maxLength)).filter((item): item is string => Boolean(item)).slice(0, maxItems);
}

const ASSET_KINDS = new Set(BRAND_ASSET_KINDS.map((k) => k.key));

/** Whatever arrives (a saved row, a form) becomes a valid kit; bad parts are dropped. */
export function cleanBrand(input: unknown): BrandKit {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const voice = (raw.voice && typeof raw.voice === "object" ? raw.voice : {}) as Record<string, unknown>;
  const seenHex = new Set<string>();
  const colors: BrandColor[] = [];
  for (const item of Array.isArray(raw.colors) ? raw.colors : []) {
    const c = (item ?? {}) as Record<string, unknown>;
    const hex = normalizeHex(c.hex);
    if (!hex || seenHex.has(hex)) continue;
    seenHex.add(hex);
    colors.push({ hex, name: str(c.name, 60), role: str(c.role, 40) });
    if (colors.length >= 24) break;
  }
  const fonts: BrandFont[] = (Array.isArray(raw.fonts) ? raw.fonts : [])
    .map((item) => {
      const f = (item ?? {}) as Record<string, unknown>;
      const name = str(f.name, 80);
      return name ? { name, usage: str(f.usage, 80), url: url(f.url) } : null;
    })
    .filter((f): f is BrandFont => Boolean(f))
    .slice(0, 12);
  const links: BrandLink[] = (Array.isArray(raw.links) ? raw.links : [])
    .map((item) => {
      const l = (item ?? {}) as Record<string, unknown>;
      const href = url(l.url);
      return href ? { label: str(l.label, 80) ?? new URL(href).hostname, url: href } : null;
    })
    .filter((l): l is BrandLink => Boolean(l))
    .slice(0, 20);
  const seenFiles = new Set<string>();
  const assets: BrandAsset[] = [];
  for (const item of Array.isArray(raw.assets) ? raw.assets : []) {
    const a = (item ?? {}) as Record<string, unknown>;
    if (typeof a.fileId !== "string" || !UUID.test(a.fileId) || seenFiles.has(a.fileId)) continue;
    seenFiles.add(a.fileId);
    const kind = typeof a.kind === "string" && ASSET_KINDS.has(a.kind as BrandAssetKind) ? (a.kind as BrandAssetKind) : "other";
    assets.push({ fileId: a.fileId, kind, label: str(a.label, 80) });
    if (assets.length >= MAX_BRAND_ASSETS) break;
  }
  return {
    colors,
    fonts,
    voice: {
      summary: str(voice.summary, 1000),
      do: list(voice.do, 20, 200),
      dont: list(voice.dont, 20, 200),
      notes: str(voice.notes, 2000),
    },
    imagery: str(raw.imagery, 1500),
    links,
    assets,
  };
}

/** How much of the kit is there, for the completeness check. */
export function brandFilled(kit: BrandKit): { logo: boolean; colors: boolean; fonts: boolean; voice: boolean } {
  return {
    logo: kit.assets.some((a) => a.kind === "logo"),
    colors: kit.colors.length > 0,
    fonts: kit.fonts.length > 0,
    voice: Boolean(kit.voice.summary) || kit.voice.do.length > 0 || kit.voice.dont.length > 0,
  };
}

/** What changed between two kits, in words, for the timeline. */
export function describeBrandChange(before: BrandKit, after: BrandKit): string[] {
  const out: string[] = [];
  const beforeHex = new Map(before.colors.map((c) => [c.hex, c]));
  const afterHex = new Map(after.colors.map((c) => [c.hex, c]));
  const added = after.colors.filter((c) => !beforeHex.has(c.hex));
  const removed = before.colors.filter((c) => !afterHex.has(c.hex));
  if (added.length) out.push(`Colours added: ${added.map((c) => `${c.hex}${c.name ? ` ${c.name}` : ""}`).join(", ")}`);
  if (removed.length) out.push(`Colours removed: ${removed.map((c) => c.hex).join(", ")}`);
  const renamed = after.colors.filter((c) => {
    const old = beforeHex.get(c.hex);
    return old && (old.name !== c.name || old.role !== c.role);
  });
  if (renamed.length) out.push(`Colours renamed: ${renamed.map((c) => c.hex).join(", ")}`);
  const fontNames = (kit: BrandKit) => kit.fonts.map((f) => `${f.name}${f.usage ? ` (${f.usage})` : ""}`).join(", ");
  if (fontNames(before) !== fontNames(after)) out.push(`Typography: ${fontNames(after) || "none"}`);
  if (JSON.stringify(before.voice) !== JSON.stringify(after.voice)) out.push("Voice and tone updated");
  if ((before.imagery ?? "") !== (after.imagery ?? "")) out.push("Imagery style updated");
  const linkSet = (kit: BrandKit) => kit.links.map((l) => l.url).sort().join("|");
  if (linkSet(before) !== linkSet(after)) out.push("Links updated");
  const assetsAdded = after.assets.filter((a) => !before.assets.some((b) => b.fileId === a.fileId));
  const assetsRemoved = before.assets.filter((a) => !after.assets.some((b) => b.fileId === a.fileId));
  if (assetsAdded.length) out.push(`${assetsAdded.length} file${assetsAdded.length === 1 ? "" : "s"} added`);
  if (assetsRemoved.length) out.push(`${assetsRemoved.length} file${assetsRemoved.length === 1 ? "" : "s"} removed`);
  return out;
}
