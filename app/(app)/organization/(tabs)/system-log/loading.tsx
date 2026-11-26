import { TabPageSkeleton } from "@/components/shared/tab-page";
import { ActivityListSkeleton } from "../../../activity/activity-list-skeleton";

export default function SystemLogLoading() {
  return (
    <TabPageSkeleton label="the system log" description="Emails, errors and sign-in links: what was sent, what failed, and why.">
      <ActivityListSkeleton />
    </TabPageSkeleton>
  );
}
