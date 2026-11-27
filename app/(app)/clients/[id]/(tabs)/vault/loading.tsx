import { TabPageSkeleton } from "@/components/shared/tab-page";
import { CardRowsSkeleton } from "@/components/shared/skeletons";
import { Card, CardContent } from "@/components/ui/card";

export default function Loading() {
  return (
    <TabPageSkeleton label="vault" action="button" actionClassName="w-28">
      <Card>
        <CardContent>
          <CardRowsSkeleton rows={3} lead="icon" />
        </CardContent>
      </Card>
    </TabPageSkeleton>
  );
}
