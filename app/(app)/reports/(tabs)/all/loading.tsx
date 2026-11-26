import { RosterTabSkeleton } from "@/components/shared/roster-skeleton";

export default function AllReportsLoading() {
  return <RosterTabSkeleton label="everyone's reports" sections={4} rows={8} />;
}
