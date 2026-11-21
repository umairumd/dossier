"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Check, ExternalLink, Eye, ImageUp, ListChecks, Loader2, MoreHorizontal, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { attachSiteImage, saveSiteSettings } from "@/lib/actions/admin/hiring";
import {
  DEFAULT_SITE,
  SITE_COPY,
  SITE_FONTS,
  SITE_LIMITS,
  contrastRatio,
  copyText,
  siteCssVars,
  siteFontsHref,
  siteImageSrc,
  type SiteCopyKey,
  type SiteFont,
  type SiteSettings,
} from "@/lib/hiring/site";
import { uploadFile } from "@/lib/storage/client";
import { cn } from "@/lib/utils";

type Colors = SiteSettings["colors"];
type Tab = "brand" | "home" | "lists" | "role" | "thanks" | "footer";
type PreviewRole = { title: string; workType: "remote" | "onsite"; positions: string[] };

const TABS: { key: Tab; label: string; preview: "home" | "list" | "role" | "thanks" }[] = [
  { key: "brand", label: "Brand", preview: "home" },
  { key: "home", label: "Home page", preview: "home" },
  { key: "lists", label: "Remote & on-site", preview: "list" },
  { key: "role", label: "Role page & form", preview: "role" },
  { key: "thanks", label: "Thank you", preview: "thanks" },
  { key: "footer", label: "Footer & sharing", preview: "home" },
];

const COLOR_FIELDS: { key: keyof Colors; label: string }[] = [
  { key: "primary", label: "Brand colour" },
  { key: "onPrimary", label: "Text on buttons" },
  { key: "heroFrom", label: "Band, from" },
  { key: "heroTo", label: "Band, to" },
  { key: "onHero", label: "Text on the band" },
  { key: "background", label: "Page background" },
  { key: "surface", label: "Cards and panels" },
  { key: "text", label: "Text" },
  { key: "muted", label: "Secondary text" },
];

/** Hiring → Careers site: every word and colour of the public site, page by page, with that page previewed beside it. */
export function SiteSettingsEditor({ initial, careersUrl, roles, orgId }: { initial: SiteSettings; careersUrl: string | null; roles: PreviewRole[]; orgId: string }) {
  const [site, setSite] = useState<SiteSettings>(initial);
  const [saved, setSaved] = useState<SiteSettings>(initial);
  const [tab, setTab] = useState<Tab>("brand");
  const [listKind, setListKind] = useState<"remote" | "onsite">("remote");
  const [pending, startTransition] = useTransition();
  const dirty = useMemo(() => JSON.stringify(site) !== JSON.stringify(saved), [site, saved]);
  const preview = TABS.find((item) => item.key === tab)!.preview;

  function set<K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) {
    setSite((current) => ({ ...current, [key]: value }));
  }
  const setCopy = (key: SiteCopyKey, value: string) => set("copy", { ...site.copy, [key]: value });

  function save() {
    startTransition(async () => {
      const result = await saveSiteSettings(site);
      if (!result.ok) return void toast.error(result.error);
      setSite(result.site);
      setSaved(result.site);
      toast.success("Saved. The careers site shows it within a minute.");
    });
  }

  const copyFields = (group: string) => (
    <div className="flex flex-col gap-4">
      {SITE_COPY.filter((item) => item.group === group).map((item) => (
        <Field key={item.key} label={item.label} hint={"hint" in item ? item.hint : "optional" in item && item.optional ? "Leave empty to hide it." : undefined}>
          {"long" in item && item.long ? (
            <Textarea rows={2} value={site.copy[item.key]} maxLength={item.max} placeholder={item.text} onChange={(event) => setCopy(item.key, event.target.value)} />
          ) : (
            <Input value={site.copy[item.key]} maxLength={item.max} placeholder={item.text} onChange={(event) => setCopy(item.key, event.target.value)} />
          )}
        </Field>
      ))}
    </div>
  );

  const warnings = [
    contrastRatio(site.colors.primary, site.colors.onPrimary) < 4.5 ? "Button text is hard to read on the brand colour." : null,
    contrastRatio(site.colors.heroTo, site.colors.onHero) < 4.5 ? "Text on the band is hard to read." : null,
    contrastRatio(site.colors.background, site.colors.text) < 7 ? "Text is low-contrast on the page background." : null,
  ].filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-5">
      {/* One bar for the whole page: where you are, and saving. */}
      {/* The page's title and the few things done now and then. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Careers site</h1>
          <p className="text-sm text-muted-foreground">
            The words, colours and logos on {careersUrl ? new URL(careersUrl).host : "the careers site"}. Saved changes show within a minute.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {careersUrl && (
            <Button variant="outline" asChild>
              <a href={careersUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink data-icon="inline-start" />
                Open the site
              </a>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem asChild>
                <Link href="/hiring/careers">
                  <Eye />
                  Preview and test the forms
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/hiring/shared">
                  <ListChecks />
                  Shared questions
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setSite({ ...DEFAULT_SITE })}>
                <RotateCcw />
                Reset to defaults
                <DropdownMenuShortcut>not saved yet</DropdownMenuShortcut>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* The parts of the site as tabs, with saving on the right; it stays in view while you scroll. */}
      <div className="sticky top-0 z-20 -mx-1 flex items-end gap-3 border-b border-line bg-background/95 px-1 pt-1 backdrop-blur">
        <nav role="tablist" aria-label="Part of the site" className="-mb-px flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={cn(
                "shrink-0 border-b-2 px-3 py-2 text-[13px] whitespace-nowrap transition-colors",
                tab === item.key ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 pb-1.5">
          {dirty ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setSite(saved)} disabled={pending}>
                Discard
              </Button>
              <Button size="sm" onClick={save} disabled={pending}>
                {pending && <Loader2 data-icon="inline-start" className="animate-spin" />}
                Save changes
              </Button>
            </>
          ) : (
            <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <Check className="size-3.5" aria-hidden />
              All saved
            </span>
          )}
        </div>
      </div>

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {tab === "brand" && (
            <>
              <Section title="Name and logos">
                <Field label="Name">
                  <Input value={site.brandName} maxLength={60} onChange={(event) => set("brandName", event.target.value)} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ImageField label="Logo on the coloured band" hint="Usually the white logo." value={site.logoUrl} dark={site.colors.heroTo} orgId={orgId} onChange={(value) => set("logoUrl", value)} />
                  <ImageField label="Logo on white pages" hint="Usually the coloured logo." value={site.logoOnLightUrl} dark={null} orgId={orgId} onChange={(value) => set("logoOnLightUrl", value)} />
                </div>
                <Field label="Main website" hint="Linked from the header.">
                  <Input value={site.mainSiteUrl ?? ""} placeholder="https://www.inomadigital.com" onChange={(event) => set("mainSiteUrl", event.target.value || null)} />
                </Field>
              </Section>
              <Section title="Colours">
                <div className="grid gap-2 sm:grid-cols-3">
                  {COLOR_FIELDS.map((field) => (
                    <ColorField key={field.key} label={field.label} value={site.colors[field.key]} onChange={(value) => set("colors", { ...site.colors, [field.key]: value })} />
                  ))}
                </div>
                {warnings.length > 0 && (
                  <ul className="flex flex-col gap-1 rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-warn">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                )}
              </Section>
              <Section title="Fonts">
                <div className="grid gap-3 sm:grid-cols-3">
                  <FontField label="Headings" value={site.fonts.heading} onChange={(value) => set("fonts", { ...site.fonts, heading: value })} />
                  <FontField label="Text" value={site.fonts.body} onChange={(value) => set("fonts", { ...site.fonts, body: value })} />
                  <FontField label="Accent line" value={site.fonts.accent} onChange={(value) => set("fonts", { ...site.fonts, accent: value })} />
                </div>
              </Section>
              <Section title="Header">{copyFields("header")}</Section>
            </>
          )}

          {tab === "home" && (
            <>
              <Section title="Top band">
                <Field label="Small line above the headline" hint="Leave empty to hide it.">
                  <Input value={site.hero.eyebrow} maxLength={SITE_LIMITS.eyebrow} onChange={(event) => set("hero", { ...site.hero, eyebrow: event.target.value })} />
                </Field>
                <Field label="Headline">
                  <Input value={site.hero.headline} maxLength={SITE_LIMITS.headline} onChange={(event) => set("hero", { ...site.hero, headline: event.target.value })} />
                </Field>
                <Field label="Accent line" hint="In the accent font, under the headline. Leave empty to hide it.">
                  <Input value={site.hero.accent} maxLength={SITE_LIMITS.accent} onChange={(event) => set("hero", { ...site.hero, accent: event.target.value })} />
                </Field>
                <Field label="Introduction">
                  <Textarea rows={3} value={site.hero.intro} maxLength={SITE_LIMITS.intro} onChange={(event) => set("hero", { ...site.hero, intro: event.target.value })} />
                </Field>
              </Section>
              <Section title="Why work with us">
                <Field label="Section title">
                  <Input value={site.perksTitle} maxLength={60} onChange={(event) => set("perksTitle", event.target.value)} />
                </Field>
                <ListEditor
                  items={site.perks}
                  max={SITE_LIMITS.perks}
                  empty={{ title: "", text: "" }}
                  addLabel="Add a point"
                  onChange={(perks) => set("perks", perks)}
                  render={(perk, change) => (
                    <div className="flex flex-1 flex-col gap-2">
                      <Input value={perk.title} placeholder="Title" maxLength={SITE_LIMITS.perkTitle} onChange={(event) => change({ ...perk, title: event.target.value })} />
                      <Textarea rows={2} value={perk.text} placeholder="One or two sentences" maxLength={SITE_LIMITS.perkText} onChange={(event) => change({ ...perk, text: event.target.value })} />
                    </div>
                  )}
                />
              </Section>
              <Section title="Roles and buttons">{copyFields("home")}</Section>
            </>
          )}

          {tab === "lists" && (
            <>
              <div className="flex rounded-lg bg-fill-hover p-0.5 text-[13px] ring-1 ring-inset ring-edge">
                {(["remote", "onsite"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setListKind(kind)}
                    className={cn("flex-1 rounded-md px-3 py-1.5", listKind === kind ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}
                  >
                    {kind === "remote" ? "/remote" : "/onsite"}
                  </button>
                ))}
              </div>
              <Section title={listKind === "remote" ? "Remote page band" : "On-site page band"}>
                <Field label="Small line" hint="Leave empty to hide it.">
                  <Input
                    value={site.pages[listKind].eyebrow}
                    maxLength={SITE_LIMITS.eyebrow}
                    onChange={(event) => set("pages", { ...site.pages, [listKind]: { ...site.pages[listKind], eyebrow: event.target.value } })}
                  />
                </Field>
                <Field label="Headline">
                  <Input
                    value={site.pages[listKind].headline}
                    maxLength={SITE_LIMITS.headline}
                    onChange={(event) => set("pages", { ...site.pages, [listKind]: { ...site.pages[listKind], headline: event.target.value } })}
                  />
                </Field>
                <Field label="Introduction">
                  <Textarea
                    rows={3}
                    value={site.pages[listKind].intro}
                    maxLength={SITE_LIMITS.intro}
                    onChange={(event) => set("pages", { ...site.pages, [listKind]: { ...site.pages[listKind], intro: event.target.value } })}
                  />
                </Field>
              </Section>
              <Section title="Headings and links">{copyFields("lists")}</Section>
            </>
          )}

          {tab === "role" && (
            <>
              <p className="-mb-4 text-[13px] text-muted-foreground">
                Each role&apos;s title, description and questions come from the role itself in Hiring. These are the words around them.
              </p>
              <Section title="Role page">{copyFields("role")}</Section>
              <Section title="Form">{copyFields("form")}</Section>
            </>
          )}

          {tab === "thanks" && <Section title="After applying">{copyFields("thanks")}</Section>}

          {tab === "footer" && (
            <>
              <Section title="Footer">
                {copyFields("footer")}
                <ListEditor
                  items={site.links}
                  max={SITE_LIMITS.links}
                  empty={{ label: "", url: "" }}
                  addLabel="Add a link"
                  onChange={(links) => set("links", links)}
                  render={(link, change) => (
                    <div className="grid flex-1 gap-2 sm:grid-cols-[9rem_1fr]">
                      <Input value={link.label} placeholder="Label" maxLength={SITE_LIMITS.label} onChange={(event) => change({ ...link, label: event.target.value })} />
                      <Input value={link.url} placeholder="https://" onChange={(event) => change({ ...link, url: event.target.value })} />
                    </div>
                  )}
                />
                <Field label="Contact email" hint="For questions about applying. Leave empty to hide it.">
                  <Input type="email" value={site.contactEmail ?? ""} placeholder="careers@inomadigital.com" onChange={(event) => set("contactEmail", event.target.value || null)} />
                </Field>
              </Section>
              <Section title="When the link is shared">
                <Field label="Title">
                  <Input value={site.seo.title} maxLength={SITE_LIMITS.seoTitle} onChange={(event) => set("seo", { ...site.seo, title: event.target.value })} />
                </Field>
                <Field label="Description">
                  <Textarea rows={2} value={site.seo.description} maxLength={SITE_LIMITS.seoDescription} onChange={(event) => set("seo", { ...site.seo, description: event.target.value })} />
                </Field>
                <div className="flex flex-col gap-0.5 rounded-xl border border-edge p-3">
                  <span className="text-[11px] text-muted-foreground">{careersUrl ? new URL(careersUrl).host : "careers.inomadigital.com"}</span>
                  <span className="text-sm font-medium text-info">{site.seo.title}</span>
                  <span className="text-[12.5px] text-muted-foreground">{site.seo.description}</span>
                </div>
              </Section>
            </>
          )}
        </div>

        <div className="min-w-0 xl:sticky xl:top-28">
          <p className="mb-2 text-xs text-muted-foreground">
            Preview · {preview === "home" ? "home page" : preview === "list" ? (listKind === "remote" ? "/remote" : "/onsite") : preview === "role" ? "a role page" : "after applying"}
            {dirty ? " · not saved yet" : ""}
          </p>
          <SitePreview site={site} roles={roles} page={preview} listKind={listKind} />
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="flex items-center gap-3 text-sm font-semibold">
        {title}
        <span className="h-px flex-1 bg-line" aria-hidden />
      </h2>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-[13px]">{label}</Label>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** A logo: upload a picture (kept in Dossier's storage) or paste a link, previewed on the background it sits on. */
function ImageField({ label, hint, value, dark, orgId, onChange }: { label: string; hint: string; value: string | null; dark: string | null; orgId: string; onChange: (value: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);
  const src = siteImageSrc(value);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const uploaded = await uploadFile("careers_site", orgId, file, { keepOriginal: true });
    if (!uploaded.ok) {
      setBusy(false);
      return void toast.error(uploaded.error);
    }
    const attached = await attachSiteImage(uploaded.file.id);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (!attached.ok) return void toast.error(attached.error);
    onChange(attached.value);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-[13px]">{label}</Label>
      <div className="flex h-20 items-center justify-center rounded-lg ring-1 ring-edge" style={{ background: dark ?? "#FFFFFF" }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="max-h-12 max-w-[80%] object-contain" />
        ) : (
          <span className="text-xs" style={{ color: dark ? "#FFFFFFAA" : "#00000066" }}>
            No logo · the name shows
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="outline" size="xs" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <ImageUp />}
          Upload
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setLinking((on) => !on)}>
          Paste a link
        </Button>
        {value && (
          <Button variant="ghost" size="xs" className="ml-auto text-muted-foreground" onClick={() => onChange(null)} aria-label="Remove logo">
            <X />
          </Button>
        )}
      </div>
      {linking && <Input className="h-8 text-xs" value={value?.startsWith("file:") ? "" : (value ?? "")} placeholder="https://…/logo.svg" onChange={(event) => onChange(event.target.value || null)} />}
      <span className="text-xs text-muted-foreground">{hint} PNG, SVG or WebP.</span>
      <input ref={input} type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" className="sr-only" onChange={(event) => upload(event.target.files?.[0])} />
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <label className="flex items-center gap-2.5 rounded-lg border border-edge p-2">
      <span className="relative size-8 shrink-0 overflow-hidden rounded-md ring-1 ring-edge" style={{ background: value }}>
        <input
          type="color"
          value={value}
          onChange={(event) => {
            setDraft(event.target.value.toUpperCase());
            onChange(event.target.value.toUpperCase());
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label={label}
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[12.5px] font-medium">{label}</span>
        <input
          value={draft === value || !/^#[0-9a-f]{6}$/i.test(draft) ? draft : value}
          onChange={(event) => {
            setDraft(event.target.value);
            if (/^#[0-9a-f]{6}$/i.test(event.target.value)) onChange(event.target.value.toUpperCase());
          }}
          onBlur={() => setDraft(value)}
          className="w-full bg-transparent font-mono text-[11.5px] text-muted-foreground outline-none"
          aria-label={`${label} hex`}
        />
      </span>
    </label>
  );
}

function FontField({ label, value, onChange }: { label: string; value: SiteFont; onChange: (value: SiteFont) => void }) {
  return (
    <Field label={label}>
      <Select value={value} onValueChange={(next) => onChange(next as SiteFont)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(SITE_FONTS) as SiteFont[]).map((key) => (
            <SelectItem key={key} value={key} style={{ fontFamily: `"${SITE_FONTS[key].family}"` }}>
              {SITE_FONTS[key].family}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function ListEditor<T>({ items, max, empty, addLabel, onChange, render }: { items: T[]; max: number; empty: T; addLabel: string; onChange: (items: T[]) => void; render: (item: T, change: (item: T) => void) => React.ReactNode }) {
  const move = (index: number, by: -1 | 1) => {
    const next = [...items];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-2">
      {items.map((item, index) => (
        <div key={index} className="flex items-start gap-2 rounded-lg border border-edge p-2">
          {render(item, (changed) => onChange(items.map((current, at) => (at === index ? changed : current))))}
          <div className="flex flex-col">
            <Button variant="ghost" size="icon" className="size-7" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up">
              <ArrowUp />
            </Button>
            <Button variant="ghost" size="icon" className="size-7" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label="Move down">
              <ArrowDown />
            </Button>
            <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={() => onChange(items.filter((_, at) => at !== index))} aria-label="Remove">
              <Trash2 />
            </Button>
          </div>
        </div>
      ))}
      {items.length < max && (
        <Button variant="outline" size="sm" className="self-start border-dashed" onClick={() => onChange([...items, empty])}>
          <Plus data-icon="inline-start" />
          {addLabel}
        </Button>
      )}
    </div>
  );
}

/**
 * The site's pages as it draws them, from the same settings, so each change
 * is seen before saving. careers/ has the real pages; keep the two alike.
 */
export function SitePreview({ site, roles, page, listKind }: { site: SiteSettings; roles: PreviewRole[]; page: "home" | "list" | "role" | "thanks"; listKind: "remote" | "onsite" }) {
  const vars = siteCssVars(site) as React.CSSProperties;
  const t = (key: SiteCopyKey, values: Record<string, string | number> = {}) => copyText(site.copy, key, values);
  const sample = roles.length ? roles : [{ title: "Video Editor", workType: "remote" as const, positions: ["Full-time"] }];
  const shown = page === "list" ? sample.filter((role) => role.workType === listKind) : sample;
  const border = "color-mix(in oklab, var(--site-text) 11%, transparent)";
  const onBand = page === "home" || page === "list";
  const logo = siteImageSrc(onBand ? site.logoUrl : site.logoOnLightUrl);

  const header = (
    <div className="flex items-center justify-between px-6 py-3.5 text-[12.5px]" style={onBand ? undefined : { borderBottom: `1px solid ${border}` }}>
      <span className="flex items-center gap-2 font-bold" style={{ fontFamily: "var(--site-font-heading)" }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={site.brandName} className="h-6 w-auto" />
        ) : (
          site.brandName
        )}
        {site.copy.careersTag && <span className="font-normal opacity-70">{site.copy.careersTag}</span>}
      </span>
      <span className="flex items-center gap-3 opacity-90">
        <span>{site.copy.navRemote}</span>
        <span>{site.copy.navOnsite}</span>
        {site.mainSiteUrl && <span className="rounded-full px-2.5 py-0.5 ring-1 ring-current/50">{site.brandName}</span>}
      </span>
    </div>
  );

  const roleTiles = (list: PreviewRole[]) =>
    list.length === 0 ? (
      <p className="rounded-xl p-4 text-center text-[11.5px]" style={{ border: `1px dashed ${border}`, color: "var(--site-muted)" }}>
        {t("noRoles")}
      </p>
    ) : (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.slice(0, 6).map((role) => (
          <div key={role.title} className="flex flex-col justify-between gap-3 rounded-xl p-3" style={{ border: `1px solid ${border}` }}>
            <span className="flex flex-col">
              <span className="flex items-start justify-between gap-1.5">
                <span className="text-[12.5px] leading-tight font-semibold">{role.title}</span>
                <WherePill where={t(role.workType === "remote" ? "navRemote" : "navOnsite")} />
              </span>
              <RoleTags role={role} />
            </span>
            <span className="text-[11px] font-semibold" style={{ color: "var(--site-primary)" }}>
              {t("applyLabel")} →
            </span>
          </div>
        ))}
      </div>
    );

  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-edge" style={{ ...vars, background: "var(--site-bg)", color: "var(--site-text)", fontFamily: "var(--site-font-body)" }}>
      <link rel="stylesheet" href={siteFontsHref(site)} />
      {onBand ? (
        <div style={{ background: "radial-gradient(140% 120% at 50% 0%, var(--site-hero-from), var(--site-hero-to) 85%)", color: "var(--site-on-hero)" }}>
          {header}
          <div className="px-6 pt-4 pb-9">
            {(page === "home" ? site.hero.eyebrow : site.pages[listKind].eyebrow) && (
              <p className="mb-2 text-[10.5px] font-semibold tracking-[0.14em] uppercase opacity-85">{page === "home" ? site.hero.eyebrow : site.pages[listKind].eyebrow}</p>
            )}
            <h3 className="max-w-[16ch] text-[28px] leading-[1.04] font-extrabold tracking-tight" style={{ fontFamily: "var(--site-font-heading)" }}>
              {page === "home" ? site.hero.headline : site.pages[listKind].headline}
            </h3>
            {page === "home" && site.hero.accent && (
              <p className="mt-1 text-lg italic" style={{ fontFamily: "var(--site-font-accent)" }}>
                {site.hero.accent}
              </p>
            )}
            <p className="mt-3 max-w-md text-[12.5px] leading-relaxed opacity-90">{page === "home" ? site.hero.intro : site.pages[listKind].intro}</p>
            <div className="mt-4 flex gap-2 text-[11.5px] font-semibold">
              {(page === "home" ? site.copy.ctaRoles : site.copy.listCta) && (
                <span className="rounded-full px-3 py-1.5" style={{ background: "var(--site-on-hero)", color: "var(--site-hero-to)" }}>
                  {t(page === "home" ? "ctaRoles" : "listCta", { count: shown.length })}
                </span>
              )}
              {(page === "home" ? site.copy.ctaRemote : listKind === "remote" ? site.copy.toOnsite : site.copy.toRemote) && (
                <span className="rounded-full px-3 py-1.5 ring-1 ring-current/40">{t(page === "home" ? "ctaRemote" : listKind === "remote" ? "toOnsite" : "toRemote")}</span>
              )}
            </div>
          </div>
        </div>
      ) : (
        header
      )}

      {page === "home" && (
        <div className="flex flex-col gap-5 px-6 py-5">
          {site.perks.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-bold" style={{ fontFamily: "var(--site-font-heading)" }}>
                {site.perksTitle}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {site.perks.slice(0, 3).map((perk, index) => (
                  <div key={index} className="rounded-xl p-3" style={{ background: "var(--site-surface)" }}>
                    <p className="text-[11.5px] font-semibold">{perk.title}</p>
                    <p className="mt-0.5 text-[10.5px] leading-snug" style={{ color: "var(--site-muted)" }}>
                      {perk.text}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-sm font-bold" style={{ fontFamily: "var(--site-font-heading)" }}>
              {t("rolesTitle")}
            </p>
            {site.copy.rolesIntro && (
              <p className="-mt-1.5 text-[11px]" style={{ color: "var(--site-muted)" }}>
                {site.copy.rolesIntro}
              </p>
            )}
            <p className="mt-1 text-[10px] font-semibold tracking-wider uppercase" style={{ color: "var(--site-muted)" }}>
              {t("groupOnsite")}
            </p>
            {roleTiles(sample)}
          </div>
        </div>
      )}

      {page === "list" && (
        <div className="flex flex-col gap-2 px-6 py-5">
          <p className="text-sm font-bold" style={{ fontFamily: "var(--site-font-heading)" }}>
            {listKind === "remote" ? t("remoteListTitle") : t("onsiteListTitle")}
          </p>
          {site.copy.rolesIntro && (
            <p className="-mt-1.5 text-[11px]" style={{ color: "var(--site-muted)" }}>
              {site.copy.rolesIntro}
            </p>
          )}
          {roleTiles(shown)}
        </div>
      )}

      {page === "role" && (
        <div className="flex flex-col gap-3 px-6 py-5">
          <span className="text-[11px]" style={{ color: "var(--site-muted)" }}>
            ← {t("allRoles")}
          </span>
          <h3 className="text-2xl font-extrabold tracking-tight" style={{ fontFamily: "var(--site-font-heading)" }}>
            {sample[0].title}
          </h3>
          <div className="flex gap-1.5 text-[10.5px] font-semibold">
            <span className="flex flex-wrap items-center gap-1">
            <WherePill where={t(sample[0].workType === "remote" ? "navRemote" : "navOnsite")} />
            <RoleTags role={sample[0]} when={t("applyBy", { date: "30 Dec" })} />
          </span>
          </div>
          <div className="mt-1 flex flex-col gap-3 rounded-2xl p-4" style={{ border: `1px solid ${border}` }}>
            <div className="flex items-baseline justify-between">
              <span className="text-base font-bold" style={{ fontFamily: "var(--site-font-heading)" }}>
                {t("firstStep")}
              </span>
              <span className="text-[10.5px]" style={{ color: "var(--site-muted)" }}>
                1 / 4
              </span>
            </div>
            <div className="flex gap-1">
              {[0, 1, 2, 3].map((index) => (
                <span key={index} className="h-1 flex-1 rounded-full" style={{ background: index === 0 ? "var(--site-primary)" : border }} />
              ))}
            </div>
            <span className="text-[11.5px] font-semibold">Full name *</span>
            <span className="h-8 rounded-lg" style={{ border: `1px solid ${border}` }} />
            <div className="flex flex-col items-center gap-0.5 rounded-xl p-3 text-center" style={{ border: `1.5px dashed ${border}` }}>
              <span className="text-[11.5px] font-semibold">{t("dropFile")}</span>
              <span className="text-[10px]" style={{ color: "var(--site-muted)" }}>
                {t("fileTypes")}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11.5px] font-semibold" style={{ color: "var(--site-muted)" }}>
                ← {t("backButton")}
              </span>
              <span className="rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold" style={{ background: "var(--site-primary)", color: "var(--site-on-primary)" }}>
                {t("nextButton")} →
              </span>
            </div>
          </div>
          {site.copy.formNote && (
            <p className="text-center text-[10.5px]" style={{ color: "var(--site-muted)" }}>
              {site.copy.formNote}
            </p>
          )}
        </div>
      )}

      {page === "thanks" && (
        <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
          <span className="flex size-10 items-center justify-center rounded-full text-lg" style={{ background: "var(--site-surface)", color: "var(--site-primary)" }}>
            ✓
          </span>
          <h3 className="text-2xl font-extrabold tracking-tight" style={{ fontFamily: "var(--site-font-heading)" }}>
            {t("thanksTitle")}
          </h3>
          <p className="max-w-sm text-[12.5px]" style={{ color: "var(--site-muted)" }}>
            {t("thanksMessage", { role: sample[0].title })}
          </p>
          <div className="mt-2 flex w-full max-w-sm flex-col gap-1.5 text-left text-[12px]">
            {(["thanksStep1", "thanksStep2", "thanksStep3"] as const)
              .filter((key) => site.copy[key])
              .map((key, index) => (
                <span key={key} className="flex items-start gap-2">
                  <b className="flex size-5 shrink-0 items-center justify-center rounded-full text-[10px]" style={{ background: "var(--site-surface)" }}>
                    {index + 1}
                  </b>
                  {site.copy[key]}
                </span>
              ))}
          </div>
          <span className="mt-3 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold" style={{ border: `1px solid ${border}` }}>
            {t("thanksButton")}
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 px-6 py-3 text-[10.5px]" style={{ color: "var(--site-muted)", borderTop: `1px solid ${border}` }}>
        <span>
          © {site.brandName}
          {site.copy.footerNote ? `. ${site.copy.footerNote}` : ""}
        </span>
        {site.links.map((link, index) => (
          <span key={index} className="underline">
            {link.label}
          </span>
        ))}
        {site.contactEmail && <span>{site.contactEmail}</span>}
      </div>
    </div>
  );
}

const PILL = "rounded-full px-1.5 py-0.5 text-[9.5px] leading-none font-semibold whitespace-nowrap";

/** Remote or on-site, brand-tinted, beside the role's title. */
function WherePill({ where }: { where: string }) {
  return (
    <span className={cn(PILL, "inline-flex shrink-0 items-center gap-1")} style={{ background: "color-mix(in oklab, var(--site-primary) 12%, transparent)", color: "var(--site-primary)" }}>
      <span className="size-1 rounded-full bg-current" aria-hidden />
      {where}
    </span>
  );
}

/** The kinds of position, then the closing date, as the site draws them. */
function RoleTags({ role, when }: { role: PreviewRole; when?: string }) {
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {role.positions.map((position) => (
        <span key={position} className={PILL} style={{ background: "var(--site-surface)", color: "color-mix(in oklab, var(--site-text) 80%, transparent)" }}>
          {position}
        </span>
      ))}
      {when && (
        <span className={PILL} style={{ boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--site-text) 11%, transparent)", color: "var(--site-muted)" }}>
          {when}
        </span>
      )}
    </span>
  );
}
