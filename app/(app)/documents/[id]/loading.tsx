import { CardSkeleton, PageHeaderSkeleton, SkeletonLine } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeaderSkeleton title="Document" action="button" actionClassName="w-48" />
      <CardSkeleton label="Body" contentClassName="flex flex-col gap-3">
        <SkeletonLine className="w-3/4" />
        <SkeletonLine className="w-full" />
        <SkeletonLine className="w-5/6" />
        <SkeletonLine className="w-2/3" />
      </CardSkeleton>
    </div>
  );
}
