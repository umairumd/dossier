import Link from "next/link";
import { notFound } from "next/navigation";
import { careersUrlFor } from "@/lib/hiring/careers-org";
import { POSITION_TYPES } from "@/lib/hiring/schema";
import { copyText } from "@/lib/hiring/site";
import type { OpeningSummary } from "@/lib/hiring/types";
import { getHiringOverview, getSiteSettings } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { CareersFrame } from "./site-frame";

export const metadata = { title: "Careers site preview" };

// The careers site's home page with its own look: the top band, "why work
// with us", and every role that is open with a live form, grouped by where
// the work happens. Paused, draft and closed roles don't show.
export default async function CareersPreviewPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const [{ openings }, { site }] = await Promise.all([getHiringOverview(), getSiteSettings()]);
  const live = openings.filter((opening) => opening.status === "open" && opening.version !== null).sort((a, b) => a.title.localeCompare(b.title));
  const hidden = openings.filter((opening) => opening.status !== "closed" && !live.includes(opening));
  const roles = openings
    .filter((opening) => opening.status !== "closed")
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((opening) => ({ slug: opening.slug, title: opening.title, live: live.includes(opening) }));
  const groups: [string, OpeningSummary[]][] = [
    [copyText(site.copy, "groupOnsite"), live.filter((opening) => opening.workType === "onsite")],
    [copyText(site.copy, "groupRemote"), live.filter((opening) => opening.workType === "remote")],
  ];
  const border = "color-mix(in oklab, var(--site-text) 11%, transparent)";

  const hero = (
    <div className="px-6 pt-6 pb-12">
      {site.hero.eyebrow && <p className="mb-3 text-xs font-semibold tracking-[0.14em] uppercase opacity-85">{site.hero.eyebrow}</p>}
      <h1 className="max-w-[18ch] text-4xl leading-[1.05] font-extrabold tracking-tight text-balance" style={{ fontFamily: "var(--site-font-heading)" }}>
        {site.hero.headline}
      </h1>
      {site.hero.accent && (
        <p className="mt-2 text-2xl italic" style={{ fontFamily: "var(--site-font-accent)" }}>
          {site.hero.accent}
        </p>
      )}
      {site.hero.intro && <p className="mt-4 max-w-xl text-[15px] leading-relaxed opacity-90">{site.hero.intro}</p>}
      <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
        {site.copy.ctaRoles && (
          <a href="#roles" className="rounded-full px-4 py-2" style={{ background: "var(--site-on-hero)", color: "var(--site-hero-to)" }}>
            {copyText(site.copy, "ctaRoles", { count: live.length })}
          </a>
        )}
        {site.copy.ctaRemote && groups[1][1].length > 0 && <span className="rounded-full px-4 py-2 ring-1 ring-current/40">{copyText(site.copy, "ctaRemote")}</span>}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <CareersFrame address={careersUrlFor(profile.organization_id) ?? "careers.yourcompany.com"} site={site} roles={roles} current={null} liveUrl={careersUrlFor(profile.organization_id)} hero={hero}>
        <div className="flex flex-col gap-12">
          {site.perks.length > 0 && (
            <section className="flex flex-col gap-4">
              <h2 className="text-2xl font-bold tracking-tight" style={{ fontFamily: "var(--site-font-heading)" }}>
                {site.perksTitle}
              </h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
                {site.perks.map((perk, index) => (
                  <div key={index} className="rounded-2xl p-5" style={{ background: "var(--site-surface)" }}>
                    <h3 className="font-semibold">{perk.title}</h3>
                    {perk.text && (
                      <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--site-muted)" }}>
                        {perk.text}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
          <section id="roles" className="flex flex-col gap-5">
            <div>
              <h2 className="text-2xl font-bold tracking-tight" style={{ fontFamily: "var(--site-font-heading)" }}>
                {copyText(site.copy, "rolesTitle")}
              </h2>
              {site.copy.rolesIntro && (
                <p className="mt-1 text-sm" style={{ color: "var(--site-muted)" }}>
                  {site.copy.rolesIntro}
                </p>
              )}
            </div>
            {live.length === 0 && (
              <p className="rounded-2xl p-6 text-center text-sm" style={{ border: `1px dashed ${border}`, color: "var(--site-muted)" }}>
                {copyText(site.copy, "noRoles")}
              </p>
            )}
            {groups
              .filter(([, list]) => list.length > 0)
              .map(([title, list]) => (
                <div key={title} className="flex flex-col gap-3">
                  <p className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--site-muted)" }}>
                    {title}
                  </p>
                  {/* Tiles: three a row on a desktop, two on a phone, as on the site. */}
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
                    {list.map((opening) => (
                      <Link key={opening.id} href={`/hiring/careers/${opening.slug}`} className="group flex min-h-36 flex-col justify-between gap-4 rounded-2xl p-4 transition-shadow hover:shadow-md" style={{ border: `1px solid ${border}` }}>
                        <span className="flex flex-col gap-2">
                          <span className="flex items-start justify-between gap-2">
                            <span className="leading-tight font-bold">{opening.title}</span>
                            <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: "color-mix(in oklab, var(--site-primary) 12%, transparent)", color: "var(--site-primary)" }}>
                              {opening.workType === "remote" ? copyText(site.copy, "navRemote") : copyText(site.copy, "navOnsite")}
                            </span>
                          </span>
                          <span className="flex flex-wrap gap-1">
                            {(Object.keys(POSITION_TYPES) as (keyof typeof POSITION_TYPES)[])
                              .filter((type) => opening.positionTypes.includes(type))
                              .map((type) => (
                                <span key={type} className="rounded-full px-2 py-0.5 text-[11.5px] font-medium" style={{ background: "var(--site-surface)" }}>
                                  {POSITION_TYPES[type]}
                                </span>
                              ))}
                          </span>
                        </span>
                        <span className="text-sm font-semibold" style={{ color: "var(--site-primary)" }}>
                          {copyText(site.copy, "applyLabel")} <span className="inline-block transition-transform group-hover:translate-x-0.5">→</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
          </section>
        </div>
      </CareersFrame>
      {hidden.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          Not on the site yet:{" "}
          {hidden.map((opening, index) => (
            <span key={opening.id}>
              {index > 0 && ", "}
              <Link href={`/hiring/careers/${opening.slug}`} className="underline underline-offset-4 hover:text-foreground">
                {opening.title}
              </Link>
            </span>
          ))}
          . A role shows once its form is published and it&apos;s taking applications; you can still test its form here.
        </p>
      )}
    </div>
  );
}
