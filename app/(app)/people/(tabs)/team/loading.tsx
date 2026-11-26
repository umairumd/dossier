import { PersonCardGridSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

export default function TeamMembersLoading() {
  return (
    <TabPageSkeleton label="your team">
      <PersonCardGridSkeleton count={6} meta />
    </TabPageSkeleton>
  );
}
