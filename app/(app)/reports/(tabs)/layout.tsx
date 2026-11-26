import { redirect } from "next/navigation";
import { SectionHeader, reportsTabs } from "@/components/layout/section-tabs";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/");
  const tabs = await reportsTabs(profile);

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title="Reports" label="Report views" tabs={tabs} />
      {children}
    </div>
  );
}
