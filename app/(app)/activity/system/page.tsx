import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SystemLogView } from "@/components/admin/system-log-view";
import { ActivityTabs } from "@/components/analytics/activity-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { getSystemLog } from "@/lib/supabase/queries/admin/system-log";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { ActivityListSkeleton } from "../activity-list-skeleton";

export const metadata = { title: "System log" };

// What the system did, for owners and admins: every email, server errors
// and sign-in link problems, each with a plain explanation and the details.
export default async function SystemLogPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Activity">
        <p className="text-sm text-muted-foreground">
          Emails, errors and sign-in links: what was sent, what failed, and why.
        </p>
      </PageHeader>
      <ActivityTabs current="system" />
      <Suspense fallback={<ActivityListSkeleton />}>
        <SystemLogSection />
      </Suspense>
    </div>
  );
}

async function SystemLogSection() {
  const [log, settings] = await Promise.all([getSystemLog(), getOrganizationSettings()]);
  return (
    <SystemLogView
      entries={log.entries}
      summary={log.summary}
      errorsRecorded={log.errorsRecorded}
      windowDays={log.windowDays}
      timeZone={settings.timezone}
    />
  );
}
