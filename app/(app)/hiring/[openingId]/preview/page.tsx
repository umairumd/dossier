import { notFound, redirect } from "next/navigation";
import { getOpening } from "@/lib/supabase/queries/admin/hiring";

// The form preview now lives on the careers site preview, as applicants will see it.
export default async function FormPreviewRedirect({ params }: { params: Promise<{ openingId: string }> }) {
  const { openingId } = await params;
  const opening = await getOpening(openingId);
  if (!opening) notFound();
  redirect(`/hiring/careers/${opening.slug}`);
}
