import { Suspense } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Globe, ListChecks } from "lucide-react";
import { notFound } from "next/navigation";
import { ApplicantsTable } from "@/components/hiring/applicants-table";
import { NewOpeningDialog } from "@/components/hiring/new-opening-dialog";
import { OpeningList } from "@/components/hiring/opening-card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getApplications, getHiringOverview } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { cn } from "@/lib/utils";

export const metadata = { title: "Hiring" };

// Manage > Hiring, for owners and admins: every opening with where its
// applicants are, and every applicant across openings.
export default async function HiringPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { view } = await searchParams;
  const showAll = view === "applicants";

  return (
    <div className="flex flex-col gap-6" data-page-wide={showAll ? "" : undefined}>
      <PageHeader
        title="Hiring"
        description="Only owners and admins can see this."
        action={
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link href="/hiring/shared">
                <ListChecks data-icon="inline-start" />
                Shared questions
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/hiring/site">
                <Globe data-icon="inline-start" />
                Careers site
              </Link>
            </Button>
            <NewOpeningDialog />
          </div>
        }
      />
      <nav aria-label="Hiring views" className="flex gap-1 border-b border-edge">
        <Tab href="/hiring" active={!showAll}>
          Roles
        </Tab>
        <Tab href="/hiring?view=applicants" active={showAll}>
          All applicants
        </Tab>
      </nav>
      <Suspense key={showAll ? "all" : "openings"} fallback={<HiringSkeleton />}>
        {showAll ? <AllApplicants /> : <Openings />}
      </Suspense>
    </div>
  );
}

function Tab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "-mb-px border-b-2 px-3 py-2.5 text-sm transition-colors",
        active ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}

async function Openings() {
  const overview = await getHiringOverview();
  if (!overview.ready) return <NotReady />;
  if (overview.openings.length === 0) {
    return <EmptyState illustration="search" title="No roles yet" description="Create a role, or import your Google Form sheet to create them all at once." />;
  }
  const active = overview.openings.filter((opening) => opening.status !== "closed");
  const closed = overview.openings.filter((opening) => opening.status === "closed");
  const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
  const total = overview.openings.reduce((sum, opening) => sum + opening.total, 0);
  const fresh = overview.openings.reduce((sum, opening) => sum + opening.newThisWeek, 0);
  const notLive = active.filter((opening) => opening.version === null && opening.total > 0).length;
  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-2 text-sm text-muted-foreground">
        {active.length} {active.length === 1 ? "role" : "roles"} · {total.toLocaleString("en-US")} applicants · {fresh} new this week
        {notLive > 0 && <span className="text-warn"> · {notLive} without a live form</span>}
      </p>
      <OpeningList title="On-site roles" openings={active.filter((opening) => opening.workType === "onsite").sort(byTitle)} />
      <OpeningList title="Remote roles" openings={active.filter((opening) => opening.workType === "remote").sort(byTitle)} />
      <OpeningList title="Closed" openings={closed.sort(byTitle)} />
    </div>
  );
}

async function AllApplicants() {
  const overview = await getHiringOverview();
  if (!overview.ready) return <NotReady />;
  // The last three months first; older applicants load when the range asks for them.
  const list = await getApplications(null, { sinceDays: 90 });
  return <ApplicantsTable initial={{ rows: list.rows, hasMore: list.hasMore, failed: list.failed }} glanceQuestions={[]} openingId={null} initialRange="90" />;
}

function NotReady() {
  return <EmptyState title="Hiring isn't set up yet" description="Run the hiring migration (20261128000001_hiring.sql) in Supabase, then reload." />;
}

function HiringSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-32 w-full rounded-xl" />
    </div>
  );
}
