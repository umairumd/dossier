import { Skeleton } from "@/components/ui/skeleton";
import { DataListSkeleton } from "@/components/shared/skeletons";
import { TabPageSkeleton } from "@/components/shared/tab-page";

export default function InvitationsLoading() {
  return (
    <TabPageSkeleton label="invitations" action="button" actionClassName="w-[152px]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-full rounded-lg" />
        <DataListSkeleton
          columns="minmax(0,1.3fr) minmax(0,1fr) 5.5rem 9rem 2rem"
          header={["Person", "Department", "Role", "Invited", ""]}
          rows={4}
          cells={["text", "text", "text", "action"]}
        />
      </div>
    </TabPageSkeleton>
  );
}
