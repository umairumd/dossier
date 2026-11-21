import { Footer, Header } from "@/components/chrome";
import { RoleList, carryQuery } from "@/components/role-list";
import { getOpenings } from "@/lib/dossier";
import { t } from "@/lib/theme";

export const revalidate = 60;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Home({ searchParams }: Props) {
  const [{ site, openings }, params] = await Promise.all([getOpenings(), searchParams]);
  const query = carryQuery(params);
  const open = openings.filter((opening) => opening.status === "open");
  const onsite = open.filter((opening) => opening.workType === "onsite");
  const remote = open.filter((opening) => opening.workType === "remote");

  return (
    <>
      <Header site={site} onHero />
      <main>
        <section className="hero">
          <div className="wrap">
            {site.hero.eyebrow && <p className="eyebrow">{site.hero.eyebrow}</p>}
            <h1>{site.hero.headline}</h1>
            {site.hero.accent && <p className="accent">{site.hero.accent}</p>}
            {site.hero.intro && <p className="intro">{site.hero.intro}</p>}
            <div className="cta">
              {t(site, "ctaRoles") && (
                <a href="#roles" className="btn light">
                  {t(site, "ctaRoles", { count: open.length })}
                </a>
              )}
              {remote.length > 0 && t(site, "ctaRemote") && (
                <a href={`/remote${query}`} className="btn ghost">
                  {t(site, "ctaRemote")}
                </a>
              )}
            </div>
          </div>
        </section>

        {site.perks.length > 0 && (
          <section className="block">
            <div className="wrap">
              <div className="section-head">
                <h2>{site.perksTitle}</h2>
              </div>
              <div className="perks">
                {site.perks.map((perk) => (
                  <div key={perk.title} className="perk">
                    <h3>{perk.title}</h3>
                    {perk.text && <p>{perk.text}</p>}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="block" id="roles">
          <div className="wrap">
            <div className="section-head">
              <div>
                <h2>{t(site, "rolesTitle")}</h2>
                {t(site, "rolesIntro") && <p>{t(site, "rolesIntro")}</p>}
              </div>
            </div>
            {open.length === 0 ? (
              <RoleList site={site} openings={[]} />
            ) : (
              <>
                {onsite.length > 0 && (
                  <>
                    <p className="group-label">{t(site, "groupOnsite")}</p>
                    <RoleList site={site} openings={onsite} query={query} />
                  </>
                )}
                {remote.length > 0 && (
                  <>
                    <p className="group-label">{t(site, "groupRemote")}</p>
                    <RoleList site={site} openings={remote} query={query} />
                  </>
                )}
              </>
            )}
          </div>
        </section>
      </main>
      <Footer site={site} />
    </>
  );
}
