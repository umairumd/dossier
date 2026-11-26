import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { EmployeeList } from "@/components/admin/employee-list";
import { InviteEmployeeDialog } from "@/components/admin/invite-employee-dialog";
import { TabPage } from "@/components/shared/tab-page";
import { loadPeople } from "./people-data";
import { EveryoneSkeleton } from "./everyone-skeleton";

export const metadata = { title: "People" };

export default function PeoplePage() {
  return (
    <Suspense fallback={<EveryoneSkeleton />}>
      <EveryoneTab />
    </Suspense>
  );
}

async function EveryoneTab() {
  const profile = await getCurrentProfile();

  // Everyone is for owners and admins; a manager or supervisor gets their team.
  if (profile?.role !== "owner" && profile?.role !== "admin") {
    redirect("/people/team");
  }

  const { employees, departments, orgName, templates, lastSeenByEmployeeId, description } = await loadPeople();

  return (
    <TabPage
      description={description}
      action={<InviteEmployeeDialog departments={departments} candidates={employees} orgName={orgName} />}
      phoneAction={false}
    >

      <EmployeeList
        employees={employees}
        currentUserId={profile.id}
        departments={departments}
        candidates={employees}
        lastSeenByEmployeeId={lastSeenByEmployeeId}
        templates={templates}
        phoneAction={<InviteEmployeeDialog departments={departments} candidates={employees} orgName={orgName} />}
      />
    </TabPage>
  );
}
