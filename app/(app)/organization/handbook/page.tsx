import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { HandbookAdminList, type HandbookAdminRow } from "@/components/admin/handbook-admin-list";
import { HandbookLaunchBanner } from "@/components/handbook/launch-banner";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { countHandbookLaunchAudience } from "@/lib/actions/admin/handbook";
import { summariseAudience } from "@/lib/handbook/audience";
import { docStatus, formatShortDate } from "@/lib/handbook/format";
import { computeReadProgress } from "@/lib/handbook/progress";
import {
  getHandbookAcks,
  getHandbookDepartments,
  getHandbookPeoplePool,
  getOrgHandbookDocs,
} from "@/lib/supabase/queries/admin/handbook";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { designationOptions, pickerPeople } from "./editor-data";

export const metadata = { title: "Handbook documents" };

export default async function HandbookAdminPage() {
  const [docs, people, acks, departments, settings, launchAudience] = await Promise.all([
    getOrgHandbookDocs(),
    getHandbookPeoplePool(),
    getHandbookAcks(),
    getHandbookDepartments(),
    getOrganizationSettings(),
    countHandbookLaunchAudience(),
  ]);

  const lookups = {
    departmentNames: new Map(departments.map((department) => [department.id, department.name])),
    personNames: new Map(people.map((person) => [person.id, person.full_name])),
  };
  const active = docs.filter((doc) => !doc.archivedAt);
  const published = active.filter((doc) => doc.version > 0).length;

  const rows: HandbookAdminRow[] = docs.map((doc) => ({
    id: doc.id,
    title: doc.title,
    summary: doc.summary ?? null,
    kind: doc.kind,
    audience: summariseAudience(doc, lookups),
    status: docStatus(doc),
    state: doc.version > 0 ? "published" : "draft",
    progress:
      doc.requiresAck && doc.version > 0 && !doc.archivedAt ? computeReadProgress(doc, people, acks) : null,
    updated: formatShortDate(doc.updatedAt, settings.timezone),
    archived: Boolean(doc.archivedAt),
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Handbook"
        description={
          docs.length === 0
            ? "Policies, SOPs, job descriptions and guides people read in Dossier."
            : `${active.length} ${active.length === 1 ? "document" : "documents"} · ${published} published`
        }
        action={
          <Button asChild>
            <Link href="/organization/handbook/new">
              <Plus className="size-4" />
              New document
            </Link>
          </Button>
        }
      />

      <HandbookLaunchBanner
        launchedOn={
          settings.handbookLaunchedAt
            ? formatShortDate(settings.handbookLaunchedAt, settings.timezone)
            : null
        }
        notifyCount={launchAudience.count}
      />

      {docs.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="size-5" />}
          title="No handbook documents yet."
          description="Write a policy or a guide, choose who can see it, then publish."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/organization/handbook/new">New document</Link>
            </Button>
          }
        />
      ) : (
        <HandbookAdminList
          rows={rows}
          departments={departments.filter((department) => !department.archived)}
          people={pickerPeople(people)}
          designations={designationOptions(people)}
        />
      )}
    </div>
  );
}
