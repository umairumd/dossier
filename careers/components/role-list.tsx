import Link from "next/link";
import { POSITION_LABELS, type Opening } from "@/lib/dossier";
import { t, type Site } from "@/lib/theme";

/** Open roles as tiles (three a row on desktop, two on phones) that link to their page, keeping the link's settings (?source=, ?campaign=). */
export function RoleList({ site, openings, query = "" }: { site: Site; openings: Opening[]; query?: string }) {
  if (openings.length === 0) return <p className="empty">{t(site, "noRoles")}</p>;
  return (
    <div className="roles">
      {openings.map((opening) => (
        <Link key={opening.slug} href={`/${opening.slug}${query}`} className="role">
          <div>
            <h3>{opening.title}</h3>
            {/* Where, then what kind of position (in one fixed order), then the closing date. */}
            <div className="tags">
              <span className={`tag where ${opening.workType}`}>{opening.workType === "remote" ? t(site, "navRemote") : t(site, "navOnsite")}</span>
              {(Object.keys(POSITION_LABELS) as (keyof typeof POSITION_LABELS)[])
                .filter((type) => opening.positionTypes.includes(type))
                .map((type) => (
                  <span key={type} className="tag">
                    {POSITION_LABELS[type]}
                  </span>
                ))}
              {opening.closesOn && <span className="tag when">{t(site, "applyBy", { date: opening.closesOn })}</span>}
            </div>
          </div>
          <span className="go">
            {t(site, "applyLabel")} <span aria-hidden>→</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** ?source= and ?campaign= from the address, passed on to the role pages. */
export function carryQuery(params: Record<string, string | string[] | undefined>): string {
  const keep = new URLSearchParams();
  for (const key of ["source", "campaign"]) {
    const value = params[key];
    if (typeof value === "string" && value) keep.set(key, value.slice(0, 60));
  }
  const text = keep.toString();
  return text ? `?${text}` : "";
}
