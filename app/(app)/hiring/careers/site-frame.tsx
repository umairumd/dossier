"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Monitor, Paintbrush, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { copyText, siteCssVars, siteFontsHref, siteImageSrc, type SiteSettings } from "@/lib/hiring/site";
import { cn } from "@/lib/utils";

const HOME = "__home";

/**
 * The careers site as applicants will see it, drawn inside Dossier with the
 * site's own colours, fonts, logo and words (Hiring → Careers site), for
 * owners and admins. Pick a page, switch to a phone width, fill in a form:
 * nothing is sent. Drafts show here before they're published.
 */
export function CareersFrame({
  address,
  site,
  roles,
  current,
  liveUrl,
  hero,
  children,
}: {
  address: string;
  site: SiteSettings;
  /** Roles that can be previewed, for the page picker. */
  roles: { slug: string; title: string; live: boolean }[];
  /** The role shown, or null for the home page. */
  current: string | null;
  liveUrl: string | null;
  /** The home page's top band; other pages have a plain header. */
  hero?: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState(false);
  const logo = siteImageSrc(hero ? site.logoUrl : site.logoOnLightUrl);
  const border = "color-mix(in oklab, var(--site-text) 11%, transparent)";
  // Dossier's own tokens re-pointed at the site's colours, so the form's fields and buttons take its look.
  const theme = {
    ...siteCssVars(site),
    "--background": site.colors.background,
    "--foreground": site.colors.text,
    "--card": site.colors.background,
    "--card-foreground": site.colors.text,
    "--popover": site.colors.background,
    "--popover-foreground": site.colors.text,
    "--muted-foreground": site.colors.muted,
    "--primary": site.colors.primary,
    "--primary-foreground": site.colors.onPrimary,
    "--fill-subtle": site.colors.surface,
    "--ring": site.colors.primary,
    colorScheme: "light",
    background: "var(--site-bg)",
    color: "var(--site-text)",
    fontFamily: "var(--site-font-body)",
  } as React.CSSProperties;

  const header = (
    <header className="flex items-center justify-between gap-4 px-6 py-4 text-[13px]" style={hero ? undefined : { borderBottom: `1px solid ${border}` }}>
      <Link href="/hiring/careers" className="flex items-center gap-2 font-bold" style={{ fontFamily: "var(--site-font-heading)" }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={site.brandName} className="h-7 w-auto" />
        ) : (
          <span className="text-[15px]">{site.brandName}</span>
        )}
        {site.copy.careersTag && <span className="font-normal opacity-70">{site.copy.careersTag}</span>}
      </Link>
      <nav className={cn("flex items-center gap-4", phone && "gap-3")}>
        {!phone && (
          <>
            <span className="opacity-85">{copyText(site.copy, "navRemote")}</span>
            <span className="opacity-85">{copyText(site.copy, "navOnsite")}</span>
          </>
        )}
        {site.mainSiteUrl && <span className="rounded-full px-3 py-1 ring-1 ring-current/40">{site.brandName}</span>}
      </nav>
    </header>
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Which page, how wide, and the way out. */}
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/hiring" className="mr-2 text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Hiring
        </Link>
        <Select value={current ?? HOME} onValueChange={(value) => router.push(value === HOME ? "/hiring/careers" : `/hiring/careers/${value}`)}>
          <SelectTrigger className="w-60" aria-label="Page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={HOME}>Home page</SelectItem>
            {roles.length > 0 && <SelectSeparator />}
            {roles.map((role) => (
              <SelectItem key={role.slug} value={role.slug}>
                {role.title}
                {!role.live && <span className="text-muted-foreground"> · not live</span>}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex rounded-lg p-0.5 ring-1 ring-edge ring-inset" role="group" aria-label="Width">
          <button type="button" onClick={() => setPhone(false)} aria-pressed={!phone} title="Desktop" className={cn("rounded-md p-1.5 text-muted-foreground", !phone && "bg-fill-active text-foreground")}>
            <Monitor className="size-4" />
          </button>
          <button type="button" onClick={() => setPhone(true)} aria-pressed={phone} title="Phone" className={cn("rounded-md p-1.5 text-muted-foreground", phone && "bg-fill-active text-foreground")}>
            <Smartphone className="size-4" />
          </button>
        </div>
        <span className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/hiring/site">
              <Paintbrush data-icon="inline-start" />
              Customise
            </Link>
          </Button>
          {liveUrl && (
            <Button variant="outline" size="sm" asChild>
              <a href={liveUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink data-icon="inline-start" />
                Open live
              </a>
            </Button>
          )}
        </span>
      </div>

      <div className={cn("mx-auto w-full overflow-hidden rounded-2xl ring-1 ring-edge transition-[max-width] duration-300", phone ? "max-w-[400px]" : "max-w-none")}>
        <div className="flex items-center gap-3 border-b border-edge bg-fill-subtle px-4 py-2.5">
          {!phone && (
            <span className="flex gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-fill-active" />
              <span className="size-2.5 rounded-full bg-fill-active" />
              <span className="size-2.5 rounded-full bg-fill-active" />
            </span>
          )}
          <span className="min-w-0 flex-1 truncate rounded-md bg-background px-3 py-1 font-mono text-xs text-muted-foreground">{address}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground">Test view · nothing is sent</span>
        </div>
        <div className="theme-light" style={theme}>
          <link rel="stylesheet" href={siteFontsHref(site)} />
          {hero ? (
            <div style={{ background: "radial-gradient(140% 120% at 50% 0%, var(--site-hero-from), var(--site-hero-to) 85%)", color: "var(--site-on-hero)" }}>
              {header}
              {hero}
            </div>
          ) : (
            header
          )}
          <div className={cn("py-10", phone ? "px-4" : "px-6")}>{children}</div>
          <footer className="flex flex-wrap gap-x-4 gap-y-1 px-6 py-4 text-xs" style={{ color: "var(--site-muted)", borderTop: `1px solid ${border}` }}>
            <span>
              © {site.brandName}
              {site.copy.footerNote ? `. ${site.copy.footerNote}` : ""}
            </span>
            {site.links.map((link, index) => (
              <span key={index} className="underline underline-offset-2">
                {link.label}
              </span>
            ))}
            {site.contactEmail && <span>{site.contactEmail}</span>}
          </footer>
        </div>
      </div>
    </div>
  );
}

