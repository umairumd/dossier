import { TabPageSkeleton } from "@/components/shared/tab-page";
import { CardSkeleton, SkeletonLine } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <TabPageSkeleton label="intake">
      <div className="flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <CardSkeleton key={i} label="Section" aside="aside" contentClassName="flex flex-col gap-3">
            <SkeletonLine className="w-3/4" />
            <SkeletonLine className="w-1/2" />
            <SkeletonLine className="w-2/3" />
          </CardSkeleton>
        ))}
      </div>
    </TabPageSkeleton>
  );
}
