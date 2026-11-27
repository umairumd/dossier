import { Suspense } from "react";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { PageHeader } from "@/components/shared/page-header";
import { notFound } from "next/navigation";
import { ApplicantsTable } from "@/components/hiring/applicants-table";
import { OpeningActions } from "@/components/hiring/opening-actions";
import { careersUrlFor } from "@/lib/hiring/careers-org";
import { RoleBriefButton } from "@/components/hiring/role-brief";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { POSITION_TYPES, WORK_TYPES } from "@/lib/hiring/schema";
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
      <BreadcrumbLabel label={opening.title} />
      <PageHeader
        title={
          <>
            {opening.title}
            <Badge variant={state.variant}>{state.label}</Badge>
          </>
        }
        description={`${WORK_TYPES[opening.workType]} · ${types} · ${opening.total.toLocaleString("en-US")} ${opening.total === 1 ? "applicant" : "applicants"}${opening.closesOn ? ` · closes ${opening.closesOn}` : ""}`}
        action={
        <div className="flex items-center gap-2">
          <Suspense>
            <RoleBriefButton openingId={opening.id} title={opening.title} positionTypes={opening.positionTypes} brief={opening.aiBrief} updatedAt={opening.aiBriefUpdatedAt} docIds={opening.aiDocIds} />
          </Suspense>
          <OpeningActions
            careersUrl={careersUrlFor(profile.organization_id)}
            openingId={opening.id}
            slug={opening.slug}
            status={opening.status}
            published={opening.version !== null}
            version={opening.version}
            total={opening.total}
            lastImport={opening.lastImport}
          />
        </div>
        }
      />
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
