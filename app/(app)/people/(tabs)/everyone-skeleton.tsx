import { DataListSkeleton, ToolbarSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

// The Everyone tab while it loads (the index page: see MineSkeleton in reports).
export function EveryoneSkeleton() {
  return (
    <TabPageSkeleton label="people" action="button" actionClassName="w-[152px]">
      <div className="flex flex-col gap-4">
        <ToolbarSkeleton filter="w-[272px]" />
        <DataListSkeleton
          columns="minmax(0,1.3fr) minmax(0,1fr) 5.5rem 6.5rem 2rem"
          header={["Person", "Department", "Role", "Last seen", ""]}
          rows={8}
          cells={["text", "text", "text", "action"]}
        />
      </div>
    </TabPageSkeleton>
  );
}
