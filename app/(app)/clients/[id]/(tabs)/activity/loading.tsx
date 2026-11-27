import { TabPageSkeleton } from "@/components/shared/tab-page";
import { ActivityRowsSkeleton } from "@/components/shared/skeletons";
import { Card, CardContent } from "@/components/ui/card";

export default function Loading() {
  return (
    <TabPageSkeleton label="activity">
      <Card>
        <CardContent>
          <ActivityRowsSkeleton />
        </CardContent>
      </Card>
    </TabPageSkeleton>
  );
}
