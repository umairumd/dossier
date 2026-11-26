import { managesTeam } from "@/lib/helpers/access";
import { getCurrentProfileWithDepartment } from "@/lib/supabase/queries/profile";
import {
  getTeamRoster,
  type TeamRosterMember,
} from "@/lib/supabase/queries/manager/team";
import { getTeamInsights } from "@/lib/supabase/queries/manager/insights";
import { getSupervisedMembers } from "@/lib/supabase/queries/supervisor/team";
import { createClient } from "@/lib/supabase/server";
import { TeamMemberCard } from "@/components/manager/team-member-card";
import { EmptyState } from "@/components/shared/empty-state";
import { GroupHeading } from "@/components/shared/person-card";
import { TabPage } from "@/components/shared/tab-page";
import { formatDaysAgoShort, todayInTimezone } from "@/lib/helpers/dates";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

type MemberCardStats = {
  streak: number;
  submissionRate: number;
  submissionDetail: string;
  lastSubmittedDaysAgo: string | null;
  lastSubmittedDate: string | null;
};

function MemberGrid({
  members,
  emptyMessage,
  managerIds,
  memberStatsMap,
}: {
  members: TeamRosterMember[];
  emptyMessage: string;
  managerIds?: Set<string>;
  memberStatsMap: Map<string, MemberCardStats>;
}) {
  if (members.length === 0) {
    return (
      <EmptyState
        illustration="team"
        title={emptyMessage}
        description="People appear here once an owner or admin adds them to your team."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {members.map((member) => (
        <TeamMemberCard
          key={member.id}
          member={member}
          isManager={managerIds?.has(member.id) ?? false}
          stats={memberStatsMap.get(member.id)}
        />
      ))}
    </div>
  );
}

export const metadata = { title: "People · My team" };

export default async function TeamMembersPage() {
  const profile = await getCurrentProfileWithDepartment();

  const [deptMembers, supervisedMembers, insights, settings] = await Promise.all([
    profile && managesTeam(profile) ? getTeamRoster() : Promise.resolve([]),
    profile?.is_supervisor ? getSupervisedMembers() : Promise.resolve([]),
    getTeamInsights().catch(() => null),
    getOrganizationSettings(),
  ]);

  const memberStatsMap = new Map(
    (insights?.memberStandings ?? []).map((standing) => [
      standing.employeeId,
      {
        streak: standing.streak,
        submissionRate: standing.submissionRate,
        submissionDetail: `${standing.reportsSubmitted} of ${standing.expectedWorkingDays} days`,
        lastSubmittedDaysAgo: formatDaysAgoShort(standing.lastSubmittedDate, todayInTimezone(settings.timezone)),
        lastSubmittedDate: standing.lastSubmittedDate,
      },
    ]),
  );

  // Managers of the departments shown, so their cards carry the M tag.
  const managerIds = new Set<string>();
  if (profile && profile.managed_department_ids.length > 0) {
    const supabase = await createClient();
    const { data: managers } = await supabase
      .from("department_managers")
      .select("profile_id")
      .in("department_id", profile.managed_department_ids);
    for (const row of managers ?? []) managerIds.add(row.profile_id);
  }

  const isDeptManager =
    Boolean(profile && managesTeam(profile)) && deptMembers.length > 0;
  const deptMemberIds = new Set(deptMembers.map((member) => member.id));
  const exclusiveSupervisees = supervisedMembers.filter(
    (member) => !deptMemberIds.has(member.id),
  );
  const uniqueCount = new Set([
    ...deptMembers.map((member) => member.id),
    ...supervisedMembers.map((member) => member.id),
  ]).size;

  const section1Label = isDeptManager
    ? profile?.managed_department_names.join(", ") || "Your team"
    : "Reporting to you";
  const section1Members = isDeptManager ? deptMembers : supervisedMembers;

  const twoGroups = isDeptManager && exclusiveSupervisees.length > 0;

  return (
    <TabPage
      description={`${twoGroups ? "" : `${section1Label} · `}${uniqueCount} ${uniqueCount === 1 ? "person" : "people"}`}
    >

      <section>
        {twoGroups && <GroupHeading label={section1Label} count={section1Members.length} />}
        <MemberGrid
          members={section1Members}
          emptyMessage="No team members yet"
          managerIds={isDeptManager ? managerIds : undefined}
          memberStatsMap={memberStatsMap}
        />
      </section>

      {twoGroups && (
        <section className="mt-2">
          <GroupHeading label="Also reporting to you" count={exclusiveSupervisees.length} />
          <MemberGrid
            members={exclusiveSupervisees}
            emptyMessage="No one is assigned to you yet"
            memberStatsMap={memberStatsMap}
          />
        </section>
      )}
    </TabPage>
  );
}
