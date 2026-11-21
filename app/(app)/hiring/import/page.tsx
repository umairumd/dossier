import Link from "next/link";
import { notFound } from "next/navigation";
import { ImportChooser } from "@/components/hiring/import-chooser";
import { ImportWizard } from "@/components/hiring/import-wizard";
import { getHiringOverview } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Import a sheet" };

// One role's sheet goes to that role's import. A combined sheet (one form for
// every role) is split into roles, each with its own questions and applicants.
export default async function CombinedImportPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { openings } = await getHiringOverview();
  const roles = openings.filter((opening) => opening.status !== "closed").map((opening) => ({ id: opening.id, title: opening.title }));
  return (
    <div className="flex flex-col gap-6" data-page-wide="">
      <Link href="/hiring" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Hiring
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Import a sheet</h1>
        <p className="text-sm text-muted-foreground">
          Bring in applicants from a Google Form sheet. For several roles, each role gets its own questions and questions everyone answered become shared.
        </p>
      </div>
      <ImportChooser roles={roles}>
        <ImportWizard openingId={null} openingTitle={null} />
      </ImportChooser>
    </div>
  );
}
