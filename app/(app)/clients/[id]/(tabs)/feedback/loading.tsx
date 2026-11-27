import { TabPageSkeleton } from "@/components/shared/tab-page";
import { CardSkeleton, SkeletonLine } from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <TabPageSkeleton label="feedback" action="button" actionClassName="w-36">
      <div className="flex flex-col gap-4">
        {[0, 1].map((i) => (
          <CardSkeleton key={i} label="Date" aside="name" contentClassName="flex flex-col gap-3">
            <SkeletonLine className="w-2/3" />
            <SkeletonLine className="w-1/2" />
          </CardSkeleton>
        ))}
      </div>
    </TabPageSkeleton>
  );
}
