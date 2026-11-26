import { redirect } from "next/navigation";
import { SectionHeader, peopleTabs } from "@/components/layout/section-tabs";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function PeopleTabsLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/");

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="People" label="People views" tabs={peopleTabs(profile)} />
      {children}
    </div>
  );
}
