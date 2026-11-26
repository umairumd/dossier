import { Skeleton } from "@/components/ui/skeleton";
import { DataListSkeleton, ToolbarSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

/** A report roster tab (Team, Everyone) while it loads: date control, filters, rows. */
export function RosterTabSkeleton({
  label,
  sections = 0,
  rows = 7,
}: {
  label: string;
  sections?: number;
  rows?: number;
}) {
  return (
    <TabPageSkeleton label={label} action="nav" actionClassName="w-[152px]">
      <div className="flex flex-col gap-4">
        <ToolbarSkeleton filter="w-[348px]" />
        <DataListSkeleton
          columns="minmax(0,1fr) 7.5rem 7rem 1.25rem"
          header={["Person", "Status", "Submitted", ""]}
          rows={rows}
          cells={["badge", "text", "chevron"]}
          sections={
            sections > 0
              ? Array.from({ length: sections }, (_, i) => (
                  <Skeleton key={i} className={i % 2 ? "h-3 w-24" : "h-3 w-32"} />
                ))
              : undefined
          }
        />
      </div>
    </TabPageSkeleton>
  );
}
