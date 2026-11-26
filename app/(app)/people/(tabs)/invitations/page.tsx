import { getAllDepartments } from "@/lib/supabase/queries/admin/departments";
import { getAllEmployees } from "@/lib/supabase/queries/admin/employees";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import { InvitationList } from "@/components/admin/invitation-list";
import { InviteEmployeeDialog } from "@/components/admin/invite-employee-dialog";
import { TabPage } from "@/components/shared/tab-page";
import { redirect } from "next/navigation";
import { getInvitationStatuses } from "@/lib/invites/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "People · Invitations" };

export default async function InvitationsPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") {
    redirect("/people");
  }
  const [employees, allDepartments, orgName] = await Promise.all([
    getAllEmployees(),
    getAllDepartments(),
    getOrganizationName(),
  ]);

  const pending = employees.filter((employee) => employee.status === "invited");
  // Owners and admins only reach this page; the statuses are read with the
  // service role so the page also works before anyone has opened a link.
  const statuses = await getInvitationStatuses(
    createAdminClient(),
    pending.map((employee) => employee.id),
  );

  const departments = allDepartments
    .filter((department) => department.archived_at === null)
    .map((department) => ({
      id: department.id,
      name: department.name,
      manager_name: department.manager_name,
    }));

  return (
    <TabPage
      description={
        pending.length === 0
          ? "No pending invitations"
          : `${pending.length} pending`
      }
      action={
        <InviteEmployeeDialog
          departments={departments}
          candidates={employees}
          orgName={orgName}
        />
      }
    >

      <InvitationList
        invitations={pending}
        statuses={statuses}
        currentUserId={profile?.id ?? ""}
      />
    </TabPage>
  );
}
