import { Skeleton } from "@/components/ui/skeleton";
import { PageHeaderSkeleton, ToolbarSkeleton } from "@/components/shared/skeletons";

export default function TasksLoading() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeaderSkeleton title="Tasks" action="button" />
      <ToolbarSkeleton />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}
