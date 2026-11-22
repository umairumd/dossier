import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { PageHeader } from "@/components/shared/page-header";
import { notFound } from "next/navigation";
import { ImportWizard } from "@/components/hiring/import-wizard";
import { getOpening } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Import applicants" };

export default async function ImportPage({ params }: { params: Promise<{ openingId: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { openingId } = await params;
  const opening = await getOpening(openingId);
  if (!opening) notFound();
  return (
    <div className="flex flex-col gap-6" data-page-wide="">
      <BreadcrumbLabel label={opening.title} />
      <PageHeader title={`Import applicants into ${opening.title}`} description="Match each column once. Dossier has guessed the standard fields from the headers; check them before importing." />
      <ImportWizard openingId={opening.id} openingTitle={opening.title} />
    </div>
  );
}
