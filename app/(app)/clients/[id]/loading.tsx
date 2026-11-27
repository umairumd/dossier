import { CardSkeleton, LoadingNote, SkeletonLine } from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function ClientLoading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingNote label="Loading client" />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-7 w-48 rounded-md" />
              <Skeleton className="h-5 w-16 rounded-4xl" />
              <Skeleton className="h-5 w-20 rounded-4xl" />
            </div>
            <SkeletonLine className="w-72" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-32 rounded-lg" />
            <Skeleton className="h-9 w-24 rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-9 w-[28rem] max-w-full rounded-lg" />
      </div>
      <div className="flex flex-col gap-5">
        <SkeletonLine className="w-56" />
        <div className="grid gap-4 lg:grid-cols-3">
          <CardSkeleton label="Intake" />
          <CardSkeleton label="Health" />
          <CardSkeleton label="Money" />
        </div>
      </div>
    </div>
  );
}
