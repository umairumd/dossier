import { DataListSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

export default function TemplatesLoading() {
  return (
    <TabPageSkeleton
      label="report templates"
      description="The questions people answer in their daily report. Each department uses one template."
      action="button"
    >
      <DataListSkeleton
        columns="minmax(0,1fr) 7rem 2rem"
        header={["Template", "Questions", ""]}
        rows={4}
        lead="mobile-sub"
        cells={["text", "action"]}
      />
    </TabPageSkeleton>
  );
}
