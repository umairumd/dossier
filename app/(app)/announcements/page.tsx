import { AnnouncementsView } from "@/components/notices/announcements-view";
import { todayInTimezone } from "@/lib/helpers/dates";
import { getNoticeProgress, getPostingRights, loadAudiencePool } from "@/lib/notices/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAnnouncementsFeed } from "@/lib/supabase/queries/notices";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const [me, feed, settings] = await Promise.all([
    getCurrentProfile(),
    getAnnouncementsFeed(),
    getOrganizationSettings(),
  ]);
  if (!me?.organization_id) return null;

  const rights = await getPostingRights(me);
  const canAnnounce = rights.all || rights.departmentIds.length > 0;
  const canSendPersonal = rights.all || rights.personIds.length > 0;

  let compose = null;
  if (canAnnounce || canSendPersonal) {
    const [pool, { data: departmentRows }] = await Promise.all([
      loadAudiencePool(me.organization_id),
      createAdminClient().from("departments").select("id, name, archived_at").eq("organization_id", me.organization_id).order("name"),
    ]);
    const departments = (departmentRows ?? [])
      .filter((row) => !row.archived_at && (rights.all || rights.departmentIds.includes(row.id)))
      .map((row) => ({ id: row.id as string, name: row.name as string }));
    const people = pool
      .filter((person) => person.id !== me.id)
      .map((person) => ({
        id: person.id,
        full_name: person.full_name,
        designation: person.designation,
        role: person.role,
        employment_type: person.employment_type,
        is_remote: person.is_remote,
        department_ids: person.department_ids,
        is_supervisor: person.is_supervisor,
        is_manager: person.is_manager,
      }));
    const designations = [
      ...new Map(
        pool
          .map((person) => person.designation?.trim())
          .filter((value): value is string => Boolean(value))
          .map((value) => [value.toLowerCase(), value]),
      ).values(),
    ].sort((a, b) => a.localeCompare(b));
    compose = {
      canAnnounce,
      canSendPersonal,
      restricted: !rights.all,
      departments,
      people,
      personalTargets: rights.all ? people : people.filter((person) => rights.personIds.includes(person.id)),
      designations,
    };
  }

  const leader = me.role === "owner" || me.role === "admin";
  // People a post names directly, so "To:" can say who instead of "A person".
  const namedIds = [
    ...new Set(
      feed.flatMap((notice) =>
        notice.audiences.filter((rule) => rule.kind === "profile" && rule.value).map((rule) => rule.value as string),
      ),
    ),
  ];
  const [{ data: allDepartments }, { data: namedPeople }, progress] = await Promise.all([
    createAdminClient().from("departments").select("id, name").eq("organization_id", me.organization_id),
    namedIds.length > 0
      ? createAdminClient()
          .from("profiles")
          .select("id, full_name")
          .eq("organization_id", me.organization_id)
          .in("id", namedIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    leader || feed.some((notice) => notice.createdBy === me.id)
      ? loadAudiencePool(me.organization_id).then((pool) => getNoticeProgress(feed, me, pool))
      : Promise.resolve({}),
  ]);

  return (
    <AnnouncementsView
      notices={feed}
      viewerId={me.id}
      leader={leader}
      progress={progress}
      today={todayInTimezone(settings.timezone)}
      departmentNames={Object.fromEntries((allDepartments ?? []).map((row) => [row.id, row.name]))}
      personNames={Object.fromEntries(
        (namedPeople ?? []).filter((row) => row.full_name).map((row) => [row.id, row.full_name as string]),
      )}
      compose={compose}
    />
  );
}
