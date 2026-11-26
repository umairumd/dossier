import { Skeleton } from "@/components/ui/skeleton";
import { TabPageSkeleton } from "@/components/shared/tab-page";

export default function OrgChartLoading() {
  return (
    <TabPageSkeleton label="the org chart">
      <div className="surface-card flex flex-col items-center gap-8 rounded-xl bg-card p-6">
        <div className="flex flex-wrap justify-center gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-56 rounded-xl" />
          ))}
        </div>
        <div className="grid w-full grid-cols-2 gap-4 md:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="mx-auto h-6 w-24 rounded-full" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    </TabPageSkeleton>
  );
}
