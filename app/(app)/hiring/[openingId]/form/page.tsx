import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { PageHeader } from "@/components/shared/page-header";
import { notFound } from "next/navigation";
import { FormBuilder } from "@/components/hiring/form-builder";
import { careersUrlFor } from "@/lib/hiring/careers-org";
import { UseImportedBanner } from "@/components/hiring/use-imported-banner";
import { getOpening, getSharedSets } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Role form" };

export default async function OpeningFormPage({ params }: { params: Promise<{ openingId: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { openingId } = await params;
  const [opening, sharedSets] = await Promise.all([getOpening(openingId), getSharedSets()]);
  if (!opening) notFound();
  return (
    <div className="flex flex-col gap-6">
      <BreadcrumbLabel label={opening.title} />
      <PageHeader
        title={`${opening.title} · form`}
        description="Shared sections and this role's own questions, in the order you set. Publishing puts them together into the form applicants see."
      />
      {opening.draftQuestions.length === 0 && opening.lastImport && opening.lastImport.questions > 0 && (
        <UseImportedBanner openingId={opening.id} versionId={opening.lastImport.versionId} count={opening.lastImport.questions} goToForm={false} />
      )}
      {/* Keyed so the builder starts again from the saved questions when they change from outside it. */}
      <FormBuilder key={opening.draftQuestions.map((question) => question.id).join(",")} opening={opening} sharedSets={sharedSets} careersUrl={careersUrlFor(profile.organization_id)} />
    </div>
  );
}
