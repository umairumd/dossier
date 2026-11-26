import { Skeleton } from "@/components/ui/skeleton";
import { CardSkeleton, ReportHistorySkeleton, TodayReportSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

// The Mine tab while it loads. It is the section's index page, so it has no
// loading.tsx of its own (that would cover every other tab too); the page
// wraps itself in Suspense with this instead.
export function MineSkeleton() {
  return (
    <TabPageSkeleton label="your reports" description={false}>
      <TodayReportSkeleton />
      <CardSkeleton label="Report history" contentClassName="flex flex-col gap-4">
        <Skeleton className="h-9 w-full rounded-lg" />
        <ReportHistorySkeleton rows={6} />
      </CardSkeleton>
    </TabPageSkeleton>
  );
}
