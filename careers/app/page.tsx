import Link from "next/link";
import { getOpenings, POSITION_LABELS } from "@/lib/dossier";

export const revalidate = 60;

export default async function Home() {
  const { organization, openings } = await getOpenings();
  const office = openings.filter((opening) => opening.workType === "onsite" && opening.status === "open");
  const remote = openings.filter((opening) => opening.workType === "remote" && opening.status === "open");
  const officeTypes = [...new Set(office.flatMap((opening) => opening.positionTypes))];

  return (
    <main>
      <div className="wrap">
        <h1>Work with {organization ?? "us"}</h1>
        <p className="lead">Open roles below. Applying takes a few minutes and needs no account.</p>

        {office.length > 0 && (
          <>
            <p className="eyebrow">At our office</p>
            <Link href="/office" className="card role">
              <div>
                <h2>Office roles · {office.length} open</h2>
                <div className="chips">
                  {officeTypes.map((type) => (
                    <span key={type} className="chip">
                      {POSITION_LABELS[type]}
                    </span>
                  ))}
                </div>
                <p className="muted" style={{ margin: "8px 0 0", fontSize: 14 }}>
                  {office.map((opening) => opening.title).join(", ")}
                </p>
              </div>
              <span className="btn">Apply</span>
            </Link>
          </>
        )}

        {remote.length > 0 && (
          <>
            <p className="eyebrow">Remote</p>
            {remote.map((opening) => (
              <Link key={opening.slug} href={`/${opening.slug}`} className="card role">
                <div>
                  <h2>{opening.title}</h2>
                  <div className="chips">
                    <span className="chip">Remote</span>
                    {opening.positionTypes.map((type) => (
                      <span key={type} className="chip">
                        {POSITION_LABELS[type]}
                      </span>
                    ))}
                  </div>
                  {opening.closesOn && (
                    <p className="muted" style={{ margin: "8px 0 0", fontSize: 14 }}>
                      Apply by {opening.closesOn}
                    </p>
                  )}
                </div>
                <span className="btn">Apply</span>
              </Link>
            ))}
          </>
        )}

        {office.length === 0 && remote.length === 0 && (
          <p className="card muted" style={{ marginTop: 32 }}>
            No open roles right now. New openings appear here as soon as they&apos;re published.
          </p>
        )}
      </div>
    </main>
  );
}
