import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplicantsTable } from "@/components/hiring/applicants-table";
import { OpeningActions } from "@/components/hiring/opening-actions";
import { RoleBriefButton } from "@/components/hiring/role-brief";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { POSITION_TYPES, WORK_TYPES } from "@/lib/hiring/schema";
import { Eye, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UseImportedBanner } from "@/components/hiring/use-imported-banner";
import { getApplications, getOpening } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Role" };


export default async function OpeningPage({ params }: { params: Promise<{ openingId: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { openingId } = await params;
  const opening = await getOpening(openingId);
  if (!opening) notFound();
  const state =
    opening.status === "closed"
      ? { label: "Closed", variant: "neutral" as const }
      : opening.version === null
        ? { label: "Form not live", variant: "warning" as const }
        : opening.status === "open"
          ? { label: "Taking applications", variant: "success" as const }
          : { label: "Paused", variant: "warning" as const };
  const types = (Object.keys(POSITION_TYPES) as (keyof typeof POSITION_TYPES)[])
    .filter((type) => opening.positionTypes.includes(type))
    .map((type) => POSITION_TYPES[type])
    .join(" · ");

  return (
    <div className="flex flex-col gap-6" data-page-wide="">
      <Link href="/hiring" className="w-fit text-sm text-muted-foreground transition-colors hover:text-foreground">
        ← Hiring
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{opening.title}</h1>
            <Badge variant={state.variant}>{state.label}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {WORK_TYPES[opening.workType]} · {types} · {opening.total.toLocaleString("en-US")} {opening.total === 1 ? "applicant" : "applicants"}
            {opening.closesOn ? ` · closes ${opening.closesOn}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Suspense>
            <RoleBriefButton openingId={opening.id} title={opening.title} positionTypes={opening.positionTypes} brief={opening.aiBrief} updatedAt={opening.aiBriefUpdatedAt} docIds={opening.aiDocIds} />
          </Suspense>
          <Button variant="ghost" asChild>
            <Link href={`/hiring/careers/${opening.slug}`}>
              <Eye data-icon="inline-start" />
              Preview
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/hiring/${opening.id}/form`}>
              <Pencil data-icon="inline-start" />
              {opening.version ? `Form live · v${opening.version}` : "Form not published"}
            </Link>
          </Button>
          <OpeningActions
            openingId={opening.id}
            slug={opening.slug}
            status={opening.status}
            published={opening.version !== null}
            total={opening.total}
            lastImport={opening.lastImport}
          />
        </div>
      </div>
      {opening.draftQuestions.length === 0 && opening.lastImport && opening.lastImport.questions > 0 && (
        <UseImportedBanner openingId={opening.id} versionId={opening.lastImport.versionId} count={opening.lastImport.questions} />
      )}
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <Applicants openingId={opening.id} />
      </Suspense>
    </div>
  );
}

async function Applicants({ openingId }: { openingId: string }) {
  const list = await getApplications(openingId);
  return <ApplicantsTable initial={{ rows: list.rows, hasMore: list.hasMore, failed: list.failed }} glanceQuestions={list.glanceQuestions} openingId={openingId} initialRange="all" />;
}
