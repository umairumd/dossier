import { firstName as firstNameOf } from "@/lib/helpers/text";
import { HandbookHome } from "@/components/handbook/handbook-home";
import { HandbookViewAsBanner } from "@/components/handbook/view-as-banner";
import { HandbookViewAsPicker } from "@/components/handbook/view-as-picker";
import { WhoToAskCard } from "@/components/handbook/who-to-ask-card";
import { buildHandbookHome } from "@/lib/handbook/home-view";
import {
  describeViewAs,
  docsVisibleTo,
  isHandbookAdmin,
  readsFor,
  resolveHandbookViewAs,
} from "@/lib/handbook/view-as";
import { getRoleLabel } from "@/lib/helpers/role-labels";
import { getHandbookPeoplePool } from "@/lib/supabase/queries/admin/handbook";
import {
  getDepartmentNameMap,
  getMyHandbookReads,
  getReadableHandbookDocs,
} from "@/lib/supabase/queries/handbook";
import {
  getMyPeopleDirectory,
  getPeopleDirectoryFor,
} from "@/lib/supabase/queries/member/people";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Handbook" };

export default async function HandbookPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string | string[] }>;
}) {
  const [{ as }, profile, settings] = await Promise.all([
    searchParams,
    getCurrentProfile(),
    getOrganizationSettings(),
  ]);
  if (!profile) return null;

  const isAdmin = isHandbookAdmin(profile.role);

  const timeZone = settings.timezone;
  const viewAs = await resolveHandbookViewAs(profile.role, as);

  const viewAsPicker = (people: Awaited<ReturnType<typeof getHandbookPeoplePool>>) => (
    <HandbookViewAsPicker
      people={people
        .filter((person) => person.id !== profile.id)
        .map((person) => ({
          id: person.id,
          name: person.full_name,
          detail: person.designation?.trim() || getRoleLabel(person.role),
        }))}
    />
  );

  if (viewAs) {
    const [allDocs, reads, directory, departmentNames, people] = await Promise.all([
      getReadableHandbookDocs(),
      readsFor(viewAs.id),
      getPeopleDirectoryFor(viewAs.id),
      getDepartmentNameMap(),
      getHandbookPeoplePool(),
    ]);
    const firstName = firstNameOf(viewAs.full_name) || viewAs.full_name;
    const view = buildHandbookHome({
      docs: docsVisibleTo(viewAs, allDocs),
      reads,
      designation: viewAs.designation,
      departmentIds: viewAs.department_ids,
      departmentNames,
      timeZone,
      asId: viewAs.id,
    });
    return (
      <HandbookHome
        {...view}
        readerName={firstName}
        headerAction={viewAsPicker(people)}
        banner={
          <HandbookViewAsBanner
            name={viewAs.full_name}
            details={describeViewAs(viewAs, departmentNames)}
            stopHref="/handbook"
          />
        }
        aside={<WhoToAskCard directory={directory} />}
      />
    );
  }

  const [docs, reads, directory, departmentNames, people] = await Promise.all([
    getReadableHandbookDocs(),
    getMyHandbookReads(),
    getMyPeopleDirectory(),
    getDepartmentNameMap(),
    isAdmin ? getHandbookPeoplePool() : Promise.resolve([]),
  ]);

  const view = buildHandbookHome({
    docs,
    reads,
    designation: profile.designation,
    departmentIds: profile.department_ids,
    departmentNames,
    timeZone,
  });

  return (
    <HandbookHome
      {...view}
      headerAction={isAdmin ? viewAsPicker(people) : undefined}
      aside={<WhoToAskCard directory={directory} />}
    />
  );
}
