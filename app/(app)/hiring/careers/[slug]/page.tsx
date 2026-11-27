import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplyPreview } from "@/components/hiring/apply-preview";
import { composeForm } from "@/lib/hiring/compose";
import { careersPath } from "@/lib/hiring/links";
import { careersUrlFor } from "@/lib/hiring/careers-org";
import { isPositionType, optionsOf, positionFromText } from "@/lib/hiring/schema";
import { getHiringOverview, getOpening, getSharedSets, getSiteSettings } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { CareersFrame } from "../site-frame";

export const metadata = { title: "Careers site preview" };

// One role's page on the careers site, with what the link sets:
// ?position= starts on that position, ?source= records where they came from.
export default async function CareersRolePreviewPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ position?: string; source?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const [{ openings }, { site }] = await Promise.all([getHiringOverview(), getSiteSettings()]);
  const summary = openings.find((opening) => opening.slug === slug);
  if (!summary) notFound();
  const [opening, sharedSets] = await Promise.all([getOpening(summary.id), getSharedSets()]);
  if (!opening) notFound();

  // Applicants get the published form; before publishing, the draft stands in.
  const questions =
    opening.liveQuestions ??
    composeForm({ title: opening.title, positionTypes: opening.positionTypes, sharedSets: opening.sharedSets, questions: opening.draftQuestions }, sharedSets);
  const position = isPositionType(query.position) && opening.positionTypes.includes(query.position) ? query.position : null;
  const source = typeof query.source === "string" ? query.source.trim().slice(0, 40) : "";

  const preset: Record<string, string> = {};
  const positionQuestion = questions.find((question) => question.id === "position_type");
  if (position && positionQuestion) {
    const label = optionsOf(positionQuestion).find((option) => positionFromText(option) === position);
    if (label) preset.position_type = label;
  }
  const channel = questions.find((question) => question.id === "channel");
  if (source && channel) {
    // A source the question offers is used as written there ("LinkedIn"); anything else as given.
    preset.channel = optionsOf(channel).find((option) => option.toLowerCase() === source.toLowerCase()) ?? source;
  }

  const base = careersUrlFor(profile.organization_id);
  const address = `${base ?? "careers.yourcompany.com"}${careersPath(slug, { position, source: source || null })}`;
  const notTaking = opening.status !== "open" || opening.version === null;
  const roles = openings
    .filter((item) => item.status !== "closed")
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((item) => ({ slug: item.slug, title: item.title, live: item.status === "open" && item.version !== null }));

  return (
    <CareersFrame address={address} site={site} roles={roles} current={slug} liveUrl={base ? `${base}${careersPath(slug)}` : null}>
      <div className="flex flex-col gap-6">
        {notTaking && (
          <p className="mx-auto max-w-xl rounded-lg px-3 py-2 text-center text-[13px]" style={{ background: "color-mix(in oklab, var(--site-primary) 10%, var(--site-surface))", color: "var(--site-text)" }}>
            {opening.version === null ? "This role's form isn't published, so applicants can't see this page yet. Showing the draft." : "This role isn't taking applications, so applicants can't see this page right now."}
          </p>
        )}
        <ApplyPreview
          key={address}
          title={opening.title}
          description={opening.description}
          workType={opening.workType}
          positionTypes={position ? [position] : opening.positionTypes}
          questions={questions}
          preset={preset}
        />
        <p className="text-center text-xs text-muted-foreground">
          <Link href="/hiring/careers" className="underline-offset-4 hover:underline">
            ← All open roles
          </Link>
        </p>
      </div>
    </CareersFrame>
  );
}
