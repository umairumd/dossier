import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ApplyForm } from "@/components/apply-form";
import { getOpenings, POSITION_LABELS } from "@/lib/dossier";

export const revalidate = 60;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { openings } = await getOpenings();
  return { title: openings.find((opening) => opening.slug === slug)?.title ?? "Role" };
}

export default async function RolePage({ params }: Props) {
  const { slug } = await params;
  const { openings } = await getOpenings();
  const opening = openings.find((item) => item.slug === slug);
  if (!opening) notFound();
  if (opening.workType === "onsite") redirect(`/office?role=${encodeURIComponent(opening.slug)}`);
  return (
    <main>
      <div className="wrap">
        <h1>{opening.title}</h1>
        <div className="chips" style={{ marginBottom: 12 }}>
          <span className="chip">Remote</span>
          {opening.positionTypes.map((type) => (
            <span key={type} className="chip">
              {POSITION_LABELS[type]}
            </span>
          ))}
        </div>
        {opening.description && (
          <p className="lead" style={{ whiteSpace: "pre-line" }}>
            {opening.description}
          </p>
        )}
        <div style={{ marginTop: 28 }}>
          {opening.status === "open" ? (
            <ApplyForm openings={[opening]} initialSlug={opening.slug} picker={false} />
          ) : (
            <p className="card muted">This role isn&apos;t taking applications for now. Check back soon.</p>
          )}
        </div>
      </div>
    </main>
  );
}
