import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApplyForm } from "@/components/apply-form";
import { Footer, Header } from "@/components/chrome";
import { carryQuery } from "@/components/role-list";
import { getOpenings, POSITION_LABELS } from "@/lib/dossier";
import { linkTag, positionFromText } from "@/lib/form";
import { DEFAULT_COPY, t } from "@/lib/theme";

export const revalidate = 60;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { openings } = await getOpenings();
  const opening = openings.find((item) => item.slug === slug);
  return { title: opening?.title ?? "Role", description: opening?.description?.slice(0, 160) ?? undefined };
}

// One role: what it is, then its form. The address can set the position
// (?position=internship) and record where people came from (?source=,
// ?campaign=); those questions are then skipped.
export default async function RolePage({ params, searchParams }: Props) {
  const [{ slug }, query, { site, openings }] = await Promise.all([params, searchParams, getOpenings()]);
  const opening = openings.find((item) => item.slug === slug);
  if (!opening) notFound();

  const wanted = typeof query.position === "string" ? query.position : null;
  const position = opening.positionTypes.find((type) => type === wanted) ?? null;
  const source = linkTag(query.source, 40);
  const campaign = linkTag(query.campaign, 60);

  const preset: Record<string, string> = {};
  const positionQuestion = opening.questions.find((question) => question.id === "position_type");
  if (position && positionQuestion) {
    const label = (positionQuestion.options ?? []).find((option) => positionFromText(option) === position);
    if (label) preset.position_type = label;
  }
  const channel = opening.questions.find((question) => question.id === "channel");
  if (source && channel) {
    const label = (channel.options ?? []).find((option) => option.toLowerCase() === source || option.toLowerCase().startsWith(source));
    if (label) preset.channel = label;
  }

  return (
    <>
      <Header site={site} />
      <main>
        <div className="wrap narrow">
          <div className="page-head">
            <a href={`/${carryQuery(query)}`} className="crumb">
              ← {t(site, "allRoles")}
            </a>
            <h1>{opening.title}</h1>
            <div className="chips" style={{ marginTop: 14 }}>
              <span className="chip">{opening.workType === "remote" ? t(site, "navRemote") : t(site, "navOnsite")}</span>
              {(position ? [position] : opening.positionTypes).map((type) => (
                <span key={type} className="chip">
                  {POSITION_LABELS[type]}
                </span>
              ))}
              {opening.closesOn && <span className="chip">{t(site, "applyBy", { date: opening.closesOn })}</span>}
            </div>
            {opening.description && <p className="lead">{opening.description}</p>}
          </div>
          <div className="apply">
            {opening.status === "open" ? (
              <ApplyForm opening={opening} preset={preset} source={source} campaign={campaign} copy={{ ...DEFAULT_COPY, ...site.copy }} />
            ) : (
              <p className="paused">{t(site, "paused")}</p>
            )}
          </div>
        </div>
      </main>
      <Footer site={site} />
    </>
  );
}
