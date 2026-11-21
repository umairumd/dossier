import Link from "next/link";
import { t, type Site } from "@/lib/theme";

/** The header: brand on the left, the role lists and the main site on the right. */
export function Header({ site, onHero = false }: { site: Site; onHero?: boolean }) {
  return (
    <header className={`top${onHero ? " on-hero" : ""}`}>
      <div className="wrap">
        <Link href="/" className="brand">
          {/* The band gets its own logo (often white), white pages theirs; the name stands in for a missing one. */}
          {(onHero ? site.logoUrl : site.logoOnLightUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={(onHero ? site.logoUrl : site.logoOnLightUrl)!} alt={site.brandName} />
          ) : (
            site.brandName
          )}
          {t(site, "careersTag") && <small>{t(site, "careersTag")}</small>}
        </Link>
        <nav className="nav" aria-label="Careers">
          <Link href="/remote" className="hide-sm">
            {t(site, "navRemote")}
          </Link>
          <Link href="/onsite" className="hide-sm">
            {t(site, "navOnsite")}
          </Link>
          {site.mainSiteUrl && (
            <a href={site.mainSiteUrl} className="pill">
              {site.brandName}
            </a>
          )}
        </nav>
      </div>
    </header>
  );
}

export function Footer({ site }: { site: Site }) {
  return (
    <footer className="foot">
      <div className="wrap">
        <span>
          © {new Date().getFullYear()} {site.brandName}.{t(site, "footerNote") ? ` ${t(site, "footerNote")}` : ""}
        </span>
        <nav aria-label="Links">
          {site.links.map((link) => (
            <a key={link.url} href={link.url} rel="noopener">
              {link.label}
            </a>
          ))}
          {site.contactEmail && <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>}
        </nav>
      </div>
    </footer>
  );
}
