import { Skeleton } from "@/components/ui/skeleton";
import { TabPageSkeleton } from "@/components/shared/tab-page";

export default function FilesLoading() {
  return (
    <TabPageSkeleton label="files" description="Everything your team has attached: how much room is left, and what is using it.">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    </TabPageSkeleton>
  );
}
