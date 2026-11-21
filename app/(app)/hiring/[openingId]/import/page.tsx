import Link from "next/link";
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
      <Link href={`/hiring/${opening.id}`} className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← {opening.title}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Import applicants into {opening.title}</h1>
        <p className="text-sm text-muted-foreground">Match each column once. Dossier has guessed the standard fields from the headers; check them before importing.</p>
      </div>
      <ImportWizard openingId={opening.id} openingTitle={opening.title} />
    </div>
  );
}
