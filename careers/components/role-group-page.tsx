import { Footer, Header } from "@/components/chrome";
import { RoleList, carryQuery } from "@/components/role-list";
import { getOpenings } from "@/lib/dossier";
import { t } from "@/lib/theme";

/** /remote and /onsite: one kind of role, with its own top band, for campaigns that advertise just that. */
export async function RoleGroupPage({ workType, params }: { workType: "remote" | "onsite"; params: Record<string, string | string[] | undefined> }) {
  const { site, openings } = await getOpenings();
  const list = openings.filter((opening) => opening.status === "open" && opening.workType === workType);
  const page = site.pages[workType];
  const query = carryQuery(params);
  const other = workType === "remote" ? { href: `/onsite${query}`, label: t(site, "toOnsite") } : { href: `/remote${query}`, label: t(site, "toRemote") };
  const otherCount = openings.filter((opening) => opening.status === "open" && opening.workType !== workType).length;
  return (
    <>
      <Header site={site} onHero />
      <main>
        <section className="hero short">
          <div className="wrap">
            {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
            <h1>{page.headline}</h1>
            {page.intro && <p className="intro">{page.intro}</p>}
            <div className="cta">
              {t(site, "listCta") && (
                <a href="#roles" className="btn light">
                  {t(site, "listCta", { count: list.length })}
                </a>
              )}
              {otherCount > 0 && other.label && (
                <a href={other.href} className="btn ghost">
                  {other.label}
                </a>
              )}
            </div>
          </div>
        </section>
        <section className="block" id="roles">
          <div className="wrap">
            <div className="section-head">
              <div>
                <h2>{workType === "remote" ? t(site, "remoteListTitle") : t(site, "onsiteListTitle")}</h2>
                {t(site, "rolesIntro") && <p>{t(site, "rolesIntro")}</p>}
              </div>
            </div>
            <RoleList site={site} openings={list} query={query} />
          </div>
        </section>
      </main>
      <Footer site={site} />
    </>
  );
}
