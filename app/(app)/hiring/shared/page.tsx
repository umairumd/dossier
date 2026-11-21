import Link from "next/link";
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
      <Link href="/hiring" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Hiring
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Shared questions</h1>
        <p className="text-sm text-muted-foreground">Questions every role asks, kept in one place. A change reaches each role&apos;s form the next time it&apos;s published.</p>
      </div>
      <SharedSetsEditor sets={sets} usage={usage} />
    </div>
  );
}
