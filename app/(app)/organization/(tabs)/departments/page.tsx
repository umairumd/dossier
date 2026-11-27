import { leaderOnlyPage } from "@/lib/helpers/page-guards";
import {
  getAllDepartments,
  getManagerCandidates,
} from "@/lib/supabase/queries/admin/departments";
import { getDeptCompletionToday } from "@/lib/supabase/queries/admin/dept-completion";
import { getHomeDay } from "@/lib/supabase/queries/home";
import { CreateDepartmentDialog } from "@/components/admin/create-department-dialog";
import { DepartmentList } from "@/components/admin/department-list";
import { TabPage } from "@/components/shared/tab-page";

export const metadata = { title: "Organization · Departments" };

export default async function DepartmentsPage() {
  await leaderOnlyPage();
  const [departments, managerCandidates, completion, day] = await Promise.all([
    getAllDepartments(),
    getManagerCandidates(),
    getDeptCompletionToday(),
    getHomeDay(),
  ]);

  return (
    <TabPage
      description={(() => {
        const active = departments.filter((department) => !department.archived_at);
        const people = active.reduce((sum, department) => sum + department.employee_count, 0);
        return `${active.length} ${active.length === 1 ? "department" : "departments"} · ${people} ${people === 1 ? "person" : "people"} assigned`;
      })()}
      action={<CreateDepartmentDialog />}
      phoneAction={false}
    >

      <DepartmentList
        departments={departments}
        managerCandidates={managerCandidates}
        offDay={day.isOffDay}
        phoneAction={<CreateDepartmentDialog />}
        completion={Object.fromEntries(
          completion.map((row) => [row.departmentId, { submitted: row.submitted, total: row.total }]),
        )}
      />
    </TabPage>
  );
}
