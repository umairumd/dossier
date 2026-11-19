import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FileManagerView } from "@/components/admin/file-manager-view";
import { PageHeader } from "@/components/shared/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getFileManager } from "@/lib/supabase/queries/admin/files";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Files" };

// Manage > Files, for owners and admins: how much room is left, every file
// with who added it and where it belongs, and the ways to free space.
export default async function FilesPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Files" description="Everything your team has attached: how much room is left, and what is using it." />
      <Suspense fallback={<FilesSkeleton />}>
        <FilesSection />
      </Suspense>
    </div>
  );
}

async function FilesSection() {
  const [manager, settings] = await Promise.all([getFileManager(), getOrganizationSettings()]);
  return <FileManagerView manager={manager} timeZone={settings.timezone} />;
}

function FilesSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-44 w-full rounded-xl" />
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
