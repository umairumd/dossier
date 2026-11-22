import { PageHeader } from "@/components/shared/page-header";
import { notFound } from "next/navigation";
import { SharedSetsEditor } from "@/components/hiring/shared-sets-editor";
import { getSharedSetUsage, getSharedSets } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Shared questions" };

export default async function SharedQuestionsPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const [sets, usage] = await Promise.all([getSharedSets(), getSharedSetUsage()]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Shared questions" description="Questions every role asks, kept in one place. A change reaches each role's form the next time it's published." />
      <SharedSetsEditor sets={sets} usage={usage} />
    </div>
  );
}
