import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FileManagerView } from "@/components/admin/file-manager-view";
import { ActivityTabs } from "@/components/analytics/activity-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { getFileManager } from "@/lib/supabase/queries/admin/files";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { ActivityListSkeleton } from "../activity-list-skeleton";

export const metadata = { title: "Files" };

// What the organization stores, for owners and admins: how much room is
// left, every file with who added it, and the way to free space.
export default async function FilesPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Activity" description="Stored files: how much room is left, and what is using it." />
      <ActivityTabs current="files" />
      <Suspense fallback={<ActivityListSkeleton />}>
        <FilesSection />
      </Suspense>
    </div>
  );
}

async function FilesSection() {
  const [manager, settings] = await Promise.all([getFileManager(), getOrganizationSettings()]);
  return <FileManagerView manager={manager} timeZone={settings.timezone} />;
}
