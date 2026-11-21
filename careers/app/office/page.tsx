import type { Metadata } from "next";
import { ApplyForm } from "@/components/apply-form";
import { getOpenings } from "@/lib/dossier";

export const revalidate = 60;
export const metadata: Metadata = { title: "Office roles" };

// One form for every on-site role: pick full-time or internship, then the
// role; that role's own questions follow.
export default async function OfficePage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  const { openings } = await getOpenings();
  const office = openings.filter((opening) => opening.workType === "onsite" && opening.status === "open");
  return (
    <main>
      <div className="wrap">
        <h1>Apply for an office role</h1>
        <p className="lead">Choose the position type and the role, then answer its questions. Fields marked * are required.</p>
        <div style={{ marginTop: 28 }}>
          {office.length > 0 ? (
            <ApplyForm openings={office} initialSlug={office.some((opening) => opening.slug === role) ? role! : null} picker />
          ) : (
            <p className="card muted">No office roles are open right now.</p>
          )}
        </div>
      </div>
    </main>
  );
}
