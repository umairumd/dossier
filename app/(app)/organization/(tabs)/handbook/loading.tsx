import { DataListSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

export default function HandbookAdminLoading() {
  return (
    <TabPageSkeleton label="the handbook" action="button">
      <DataListSkeleton
        columns="minmax(0,1fr) 8rem 11rem 6rem 5rem 2rem"
        header={["Document", "Status", "Who can see it", "Read", "Updated", ""]}
        rows={5}
        lead="mobile-sub"
        cells={["badge", "text", "text", "text", "chevron"]}
      />
    </TabPageSkeleton>
  );
}
