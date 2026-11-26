import { getAllDepartments } from "@/lib/supabase/queries/admin/departments";
import { getAllEmployees, getEmployeeLastSeen } from "@/lib/supabase/queries/admin/employees";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import { getOrgTemplates } from "@/lib/supabase/queries/templates";
import { buildOrgTree } from "@/lib/helpers/org-tree";

/** Everything the Everyone and Org chart tabs share, read in one round. */
export async function loadPeople() {
  // Last-seen needs the employee ids, so it chains off the list inside the
  // same Promise.all instead of waiting for every other read.
  const employeesP = getAllEmployees();
  const [employees, allDepartments, orgName, templates, lastSeenByEmployeeId] = await Promise.all([
    employeesP,
    getAllDepartments(),
    getOrganizationName(),
    getOrgTemplates(),
    employeesP.then((list) => getEmployeeLastSeen(list.map((employee) => employee.id))),
  ]);

  const departments = allDepartments
    .filter((department) => department.archived_at === null)
    .map((department) => ({
      id: department.id,
      name: department.name,
      manager_ids: department.managers.map((m) => m.id),
      manager_name: department.manager_name,
      template_id: department.template_id,
    }));

  const { roots, unsupervised } = buildOrgTree(
    employees,
    allDepartments.map((d) => ({ id: d.id, manager_ids: d.managers.map((m) => m.id) })),
  );

  const current = employees.filter((employee) => employee.status !== "archived").length;
  const description = `${current} ${current === 1 ? "person" : "people"} · ${departments.length} ${departments.length === 1 ? "department" : "departments"}`;

  return { employees, departments, orgName, templates, lastSeenByEmployeeId, roots, unsupervised, description };
}
