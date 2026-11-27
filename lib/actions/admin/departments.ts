"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import { countActiveDepartmentMembers } from "@/lib/supabase/queries/admin/departments";
import {
  getActorLogContext,
  logActivity,
} from "@/lib/helpers/activity-log";
import {
  validateDepartmentName,
  type DepartmentFieldErrors,
} from "@/lib/validations/department";

export interface DepartmentActionResult {
  success: boolean;
  error?: string;
  fieldErrors?: DepartmentFieldErrors;
  memberCount?: number;
}

function revalidateDepartmentPaths(departmentId?: string) {
  revalidatePath("/organization/departments");
  revalidatePath("/organization/departments");
  if (departmentId) {
    revalidatePath(`/organization/departments/${departmentId}`);
  }
}

export async function createDepartment(
  name: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const validation = validateDepartmentName(name);

  if (!validation.valid) {
    return { success: false, fieldErrors: validation.fieldErrors };
  }

  const supabase = await createClient();
  const { data: created, error } = await supabase
    .from("departments")
    .insert({ name: validation.value.name, organization_id: admin.organizationId })
    .select("id, name")
    .single();

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        fieldErrors: { name: "A department with this name already exists." },
      };
    }
    return { success: false, error: "Failed to create department." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    if (orgId && created) {
      void logActivity({
        orgId,
        eventType: "department_created",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        entityType: "department",
        entityId: created.id,
        entityName: created.name,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department create:", logError);
  }

  revalidateDepartmentPaths();

  return { success: true };
}

export async function updateDepartmentName(
  id: string,
  name: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const validation = validateDepartmentName(name);

  if (!validation.valid) {
    return { success: false, fieldErrors: validation.fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("departments")
    .update({ name: validation.value.name })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        fieldErrors: { name: "A department with this name already exists." },
      };
    }
    return { success: false, error: "Failed to update department." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    if (orgId) {
      void logActivity({
        orgId,
        eventType: "department_edited",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        entityType: "department",
        entityId: id,
        entityName: validation.value.name,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department edit:", logError);
  }

  revalidateDepartmentPaths(id);

  return { success: true };
}

// Sets the full list of a department's managers (any number). A manager who
// is not yet a member is added to profile_departments too, so they belong to
// the team they manage. An empty list leaves the department without one.
export async function setDepartmentManagers(
  departmentId: string,
  managerIds: string[],
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const supabase = await createClient();
  const wanted = [...new Set(managerIds)];

  const [{ data: dept, error: deptError }, { data: current, error: currentError }, { data: memberships }] = await Promise.all([
    supabase.from("departments").select("id, name").eq("id", departmentId).maybeSingle(),
    supabase.from("department_managers").select("profile_id").eq("department_id", departmentId),
    supabase.from("profile_departments").select("profile_id").eq("department_id", departmentId),
  ]);
  if (deptError || !dept) return { success: false, error: "Department not found." };
  if (currentError) return { success: false, error: "Failed to load the department's managers." };

  const have = new Set((current ?? []).map((row) => row.profile_id));
  const members = new Set((memberships ?? []).map((row) => row.profile_id));
  const toAdd = wanted.filter((id) => !have.has(id));
  const toRemove = [...have].filter((id) => !wanted.includes(id));

  if (toAdd.length > 0) {
    const newMembers = toAdd.filter((id) => !members.has(id));
    if (newMembers.length > 0) {
      const { error: memberError } = await supabase
        .from("profile_departments")
        .insert(newMembers.map((profile_id) => ({ profile_id, department_id: departmentId })));
      if (memberError) return { success: false, error: "Failed to add a manager to this department." };
    }
    const { error: addError } = await supabase
      .from("department_managers")
      .insert(toAdd.map((profile_id) => ({ profile_id, department_id: departmentId })));
    if (addError) return { success: false, error: "Failed to assign managers. Please try again." };
  }
  if (toRemove.length > 0) {
    const { error: removeError } = await supabase
      .from("department_managers")
      .delete()
      .eq("department_id", departmentId)
      .in("profile_id", toRemove);
    if (removeError) return { success: false, error: "Failed to remove a manager. Please try again." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    if (orgId && dept) {
      void logActivity({
        orgId,
        eventType: "department_edited",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        entityType: "department",
        entityId: dept.id,
        entityName: dept.name,
        metadata: {
          action: "managers_changed",
          managerIds: wanted,
          added: toAdd,
          removed: toRemove,
        },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log manager assignment:", logError);
  }

  revalidateDepartmentPaths(departmentId);
  revalidatePath("/people");

  return { success: true };
}

export async function addEmployeeToDepartment(
  employeeId: string,
  departmentId: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const supabase = await createClient();

  const { data: existing, error: existingError } = await supabase
    .from("profile_departments")
    .select("profile_id")
    .eq("department_id", departmentId)
    .eq("profile_id", employeeId)
    .maybeSingle();

  if (existingError) {
    return { success: false, error: "Failed to add member." };
  }

  if (existing) {
    return { success: false, error: "Already in this department" };
  }

  const { error } = await supabase.from("profile_departments").insert({
    profile_id: employeeId,
    department_id: departmentId,
  });

  if (error) {
    return { success: false, error: "Failed to add member." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const adminClient = createAdminClient();
    const [{ data: target }, { data: dept }] = await Promise.all([
      adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", employeeId)
        .maybeSingle(),
      adminClient
        .from("departments")
        .select("name")
        .eq("id", departmentId)
        .maybeSingle(),
    ]);

    if (orgId) {
      void logActivity({
        orgId,
        eventType: "department_assigned",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: employeeId,
        targetName: target?.full_name ?? undefined,
        entityType: "department",
        entityId: departmentId,
        entityName: dept?.name ?? undefined,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department assignment:", logError);
  }

  revalidateDepartmentPaths(departmentId);
  revalidatePath("/people");
  revalidatePath(`/people/${employeeId}`);

  return { success: true };
}

export async function removeEmployeeFromDepartment(
  employeeId: string,
  departmentId: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const supabase = await createClient();

  const { data: department, error: departmentError } = await supabase
    .from("departments")
    .select("name")
    .eq("id", departmentId)
    .maybeSingle();

  if (departmentError || !department) {
    return { success: false, error: "Department not found." };
  }

  // Someone taken out of a department stops managing it too.
  const { error: clearError } = await supabase
    .from("department_managers")
    .delete()
    .eq("department_id", departmentId)
    .eq("profile_id", employeeId);
  if (clearError) {
    return { success: false, error: "Failed to remove member." };
  }

  const { error } = await supabase
    .from("profile_departments")
    .delete()
    .eq("department_id", departmentId)
    .eq("profile_id", employeeId);

  if (error) {
    return { success: false, error: "Failed to remove member." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const adminClient = createAdminClient();
    const { data: target } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", employeeId)
      .maybeSingle();

    if (orgId) {
      void logActivity({
        orgId,
        eventType: "department_assigned",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: employeeId,
        targetName: target?.full_name ?? undefined,
        entityType: "department",
        entityId: departmentId,
        entityName: department.name,
        metadata: { action: "removed" },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department removal:", logError);
  }

  revalidateDepartmentPaths(departmentId);
  revalidatePath("/people");
  revalidatePath(`/people/${employeeId}`);

  return { success: true };
}

// archiveDepartment warns (returns memberCount) when active members are
// still assigned via profile_departments. archiveDepartmentForce skips
// that check after the admin confirms in the UI.
async function performArchive(
  departmentId: string,
  adminId: string,
): Promise<DepartmentActionResult> {
  const supabase = await createClient();
  const { data: dept, error } = await supabase
    .from("departments")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", departmentId)
    .select("id, name")
    .single();

  if (error) {
    return { success: false, error: "Failed to archive department." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(adminId);
    if (orgId && dept) {
      void logActivity({
        orgId,
        eventType: "department_archived",
        actorId: adminId,
        actorName: actorName ?? undefined,
        entityType: "department",
        entityId: dept.id,
        entityName: dept.name,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department archive:", logError);
  }

  revalidateDepartmentPaths(departmentId);

  return { success: true };
}

export async function archiveDepartment(
  departmentId: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const memberCount = await countActiveDepartmentMembers(departmentId);

  if (memberCount > 0) {
    return {
      success: false,
      error: `This department has ${memberCount} active member(s). Remove them from the department before archiving, or they will become unassigned.`,
      memberCount,
    };
  }

  return performArchive(departmentId, admin.id);
}

export async function archiveDepartmentForce(
  departmentId: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  return performArchive(departmentId, admin.id);
}

export async function restoreDepartment(
  departmentId: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const supabase = await createClient();
  const { data: dept, error } = await supabase
    .from("departments")
    .update({ archived_at: null })
    .eq("id", departmentId)
    .select("id, name")
    .single();

  if (error) {
    return { success: false, error: "Failed to restore department." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    if (orgId && dept) {
      void logActivity({
        orgId,
        eventType: "department_edited",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        entityType: "department",
        entityId: dept.id,
        entityName: dept.name,
        metadata: { action: "restored" },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department restore:", logError);
  }

  revalidateDepartmentPaths(departmentId);

  return { success: true };
}

// Permanent delete: only allowed once already archived (checked
// server-side). Safe to run even if an archived employee's department_id
// still points here — profiles.department_id -> departments.id is
// ON DELETE SET NULL (see the migration accompanying this feature), so
// that reference is cleared automatically rather than blocking the delete.
export async function permanentlyDeleteDepartment(
  departmentId: string,
): Promise<DepartmentActionResult> {
  const admin = await requireAdminUser();

  const supabase = await createClient();
  const { data: department, error: fetchError } = await supabase
    .from("departments")
    .select("archived_at, name")
    .eq("id", departmentId)
    .maybeSingle();

  if (fetchError || !department) {
    return { success: false, error: "Department not found." };
  }

  if (!department.archived_at) {
    return {
      success: false,
      error: "Only archived departments can be permanently deleted.",
    };
  }

  const adminClient = createAdminClient();
  const { error } = await adminClient
    .from("departments")
    .delete()
    .eq("id", departmentId);

  if (error) {
    return { success: false, error: "Failed to permanently delete department." };
  }

  // Log only once the delete has actually succeeded.
  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    if (orgId) {
      void logActivity({
        orgId,
        eventType: "department_archived",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        entityType: "department",
        entityName: department.name,
        metadata: { action: "permanently_deleted" },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department delete:", logError);
  }

  revalidateDepartmentPaths();
  revalidatePath("/people");

  return { success: true };
}
