import { getAllDepartments } from "@/lib/supabase/queries/admin/departments";
import { getAllEmployees } from "@/lib/supabase/queries/admin/employees";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import { InvitationList } from "@/components/admin/invitation-list";
import { InviteEmployeeDialog } from "@/components/admin/invite-employee-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { getInvitationStatuses } from "@/lib/invites/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Invitations" };

export default async function InvitationsPage() {
  const [employees, allDepartments, orgName, profile] = await Promise.all([
    getAllEmployees(),
    getAllDepartments(),
    getOrganizationName(),
    getCurrentProfile(),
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
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Invitations"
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
      />

      <InvitationList
        invitations={pending}
        statuses={statuses}
        currentUserId={profile?.id ?? ""}
      />
    </div>
  );
}
