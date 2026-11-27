import { CardSkeleton, PageHeaderSkeleton, SkeletonLine } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeaderSkeleton title="Invoice" action="button" actionClassName="w-56" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <CardSkeleton label="Lines" contentClassName="flex flex-col gap-3">
          <SkeletonLine className="w-3/4" />
          <SkeletonLine className="w-2/3" />
          <SkeletonLine className="w-1/2" />
        </CardSkeleton>
        <CardSkeleton label="Totals" contentClassName="flex flex-col gap-3">
          <SkeletonLine className="w-full" />
          <SkeletonLine className="w-full" />
        </CardSkeleton>
      </div>
    </div>
  );
}
