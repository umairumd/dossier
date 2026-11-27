"use server";

import { deleteFilesFor } from "@/lib/storage/files";
import { revalidatePath } from "next/cache";
import { createNotification } from "@/lib/notifications/create";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import {
  countActiveAdmins,
  countAllAdmins,
} from "@/lib/supabase/queries/admin/employees";
import { randomBytes } from "node:crypto";
import { sendInvitation } from "@/lib/invites/link";
import { revokeInvitationsFor } from "@/lib/invites/tokens";
import { accountFor, deleteProfileOrAccount, setAccountAccess } from "@/lib/organizations/accounts";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import {
  getActorLogContext,
  logActivity,
} from "@/lib/helpers/activity-log";
import {
  ensureLeaveBalanceRecord,
  firstOfMonthContaining,
} from "@/lib/helpers/leave-balance";
import {
  validateEditEmployeeInput,
  validateInviteEmployeeInput,
  type EditEmployeeInput,
  type EmployeeFieldErrors,
  type InviteEmployeeInput,
} from "@/lib/validations/employee";

export interface InviteEmployeeResult {
  success: boolean;
  error?: string;
  fieldErrors?: EmployeeFieldErrors;
  /** True when the invitation email went out. */
  emailSent?: boolean;
  /** One-time link to share by hand; a new one replaces it. */
  inviteLink?: string | null;
}

export interface EmployeeActionResult {
  success: boolean;
  error?: string;
  fieldErrors?: EmployeeFieldErrors;
}

// One year — effectively permanent until explicitly reactivated, and
// reversible (setEmployeeActive(id, true) / restoreEmployee both set
// ban_duration back to "none").
const DEACTIVATION_BAN_DURATION = "8760h";

function revalidateEmployeePaths(employeeId: string) {
  revalidatePath("/people");
  revalidatePath(`/people/${employeeId}`);
  revalidatePath("/people/invitations");
}

export async function inviteEmployee(
  input: InviteEmployeeInput,
): Promise<InviteEmployeeResult> {
  await requireAdminUser();

  const validation = validateInviteEmployeeInput(input);

  if (!validation.valid) {
    return { success: false, fieldErrors: validation.fieldErrors };
  }

  const { email, fullName, role, designation, departmentId, supervisorId, isRemote, employmentType } =
    validation.value;
  const adminClient = createAdminClient();
  // Nobody ever sees this password: the person signs in with the emailed
  // one-time link and chooses their own on /onboarding. The suffix satisfies
  // any password rule set in Supabase.
  const initialPassword = `${randomBytes(32).toString("base64url")}aA1!`;

  // Resolve org before createUser so the invitee profile can be stamped
  // with organization_id (handle_new_user does not set it).
  const supabase = await createClient();
  const adminProfile = await getCurrentProfile();
  // The inviter as a profile in this organization (an account can be in several).
  const adminUser = adminProfile ? { id: adminProfile.id } : null;

  if (!adminUser || !adminProfile) {
    return { success: false, error: "Not authenticated." };
  }

  const orgId = adminProfile.organization_id;
  if (!orgId) {
    return {
      success: false,
      error: "Your account is missing an organization. Contact support.",
    };
  }

  // createUser with a confirmed email, so the account and its profile exist
  // before the link is made. The employee opens the emailed link and is
  // sent to /onboarding until they set a permanent password.
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password: initialPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  // The id every table will reference: the new account's id, or a fresh
  // profile id when the account already exists (a member of another
  // organization on Dossier joining this one too).
  let userId: string;
  let existingAccount = false;

  if (error) {
    if (
      error.code === "email_exists" ||
      error.message?.toLowerCase().includes("already been registered")
    ) {
      const { data: accountId } = await adminClient.rpc("account_id_for_email", { p_email: email });
      if (typeof accountId !== "string") {
        return { success: false, fieldErrors: { email: "An account with this email already exists." } };
      }
      const { data: already } = await adminClient
        .from("profiles")
        .select("id")
        .eq("user_id", accountId)
        .eq("organization_id", orgId)
        .maybeSingle();
      if (already) {
        return { success: false, fieldErrors: { email: "This person is already in your organization (check Archived)." } };
      }
      const profileId = crypto.randomUUID();
      const { error: profileInsertError } = await adminClient.from("profiles").insert({
        id: profileId,
        user_id: accountId,
        full_name: fullName,
        role: "member",
        organization_id: orgId,
        // They already have a password: no onboarding, just the invitation to accept.
        has_onboarded: true,
        onboarded_at: new Date().toISOString(),
        contract_start: firstOfMonthContaining(new Date().toISOString().slice(0, 10)),
      });
      if (profileInsertError) {
        console.error("[invite] Could not add the existing account to this organization:", profileInsertError.message);
        return { success: false, error: "Failed to create the invitation." };
      }
      userId = profileId;
      existingAccount = true;
    } else {
      // Keep the cause in the server logs: a database error here usually
      // means the signup trigger (handle_new_user) could not insert the profile.
      console.error("[invite] createUser failed:", error.code, error.message);
      return { success: false, error: "Failed to create the invitation." };
    }
  } else {
    userId = data.user.id;
  }

  // The signup trigger (handle_new_user) already created a baseline
  // profile (role='member'); this applies the role and name the admin
  // chose. Department assignment is a separate action.
  // Shift is NOT assigned here — use Assign shift on the employee detail
  // page after invite.
  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      role,
      organization_id: orgId,
    })
    .eq("id", userId);

  if (profileError) {
    return {
      success: false,
      error:
        "Invitation created, but couldn't set the employee's role. Edit them from the list to fix this.",
    };
  }

  const createdDay =
    (!existingAccount && data?.user?.created_at?.slice(0, 10)) ||
    new Date().toISOString().slice(0, 10);
  const contractStart = firstOfMonthContaining(createdDay);

  const profileUpdate: Record<string, unknown> = {
    is_remote: isRemote ?? false,
    employment_type: employmentType ?? "full_time",
    organization_id: orgId,
    contract_start: contractStart,
  };
  if (designation) {
    profileUpdate.designation = designation;
  }

  const { error: extensionError } = await supabase
    .from("profiles")
    .update(profileUpdate)
    .eq("id", userId);

  if (extensionError) {
    console.error("Failed to set invite profile extensions.", extensionError);
  }

  // Auto-init leave balance (idempotent) from profiles.contract_start.
  try {
    const leaveResult = await ensureLeaveBalanceRecord(
      adminClient,
      userId,
      orgId,
      contractStart,
    );
    if (!leaveResult.success) {
      console.error(
        "Failed to initialize leave balance on invite:",
        leaveResult.error,
      );
    }
  } catch (leaveError) {
    console.error("Failed to initialize leave balance on invite:", leaveError);
  }

  if (departmentId) {
    const { error: departmentError } = await supabase
      .from("profile_departments")
      .insert({ profile_id: userId, department_id: departmentId });

    if (departmentError) {
      console.error("Failed to assign department on invite.", departmentError);
    }
  }

  if (supervisorId) {
    const { error: supervisorError } = await supabase
      .from("member_supervisors")
      .insert({ member_id: userId, supervisor_id: supervisorId });

    if (supervisorError) {
      console.error("Failed to assign supervisor on invite.", supervisorError);
    }
  }

  {
    const { data: admins } = await supabase
      .from("profiles")
      .select("id")
      .eq("organization_id", orgId)
      .in("role", ["owner", "admin"]);

    // Don't notify the admin who sent the invite about their own action.
    await Promise.all(
      (admins ?? [])
        .filter((admin) => admin.id !== adminUser.id)
        .map((admin) =>
          createNotification({
            orgId,
            profileId: admin.id,
            type: "employee_invited",
            title: `${fullName} has been invited`,
            entityType: "employee",
            entityId: userId,
          }),
        ),
    );

    void logActivity({
      orgId,
      eventType: "employee_invited",
      actorId: adminUser.id,
      actorName: adminProfile?.full_name ?? undefined,
      targetId: userId,
      targetName: fullName,
      entityType: "employee",
      entityId: userId,
      entityName: fullName,
    });
  }

  const invitation = await sendInvitation(adminClient, {
    email,
    fullName,
    organizationId: orgId,
    organizationName: await getOrganizationName(),
    inviterName: adminProfile?.full_name ?? null,
    profileId: userId,
    createdBy: adminUser.id,
    deliver: true,
  });

  revalidatePath("/people");
  revalidatePath("/people/invitations");

  return { success: true, emailSent: invitation.emailSent, inviteLink: invitation.link };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A fresh link for someone who hasn't finished onboarding, emailed again or
 * only returned for copying. Earlier links keep working until they expire.
 */
export async function resendInvitation(
  employeeId: string,
  options: { sendEmail: boolean },
): Promise<InviteEmployeeResult> {
  await requireAdminUser();
  if (!UUID_PATTERN.test(employeeId)) {
    return { success: false, error: "Invitation not found." };
  }

  const me = await getCurrentProfile();
  if (!me?.organization_id) {
    return { success: false, error: "Not authenticated." };
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("id, full_name, organization_id, has_onboarded, is_active, archived_at")
    .eq("id", employeeId)
    .maybeSingle();

  if (!profile || profile.organization_id !== me.organization_id) {
    return { success: false, error: "Invitation not found." };
  }
  if (profile.has_onboarded) {
    return { success: false, error: "They have already joined. Use Forgot password on the sign-in page instead." };
  }
  if (!profile.is_active || profile.archived_at) {
    return { success: false, error: "This account is deactivated." };
  }

  const link = await accountFor(adminClient, employeeId);
  const { data: account, error: accountError } = link
    ? await adminClient.auth.admin.getUserById(link.userId)
    : { data: null, error: new Error("No account") };
  const email = account?.user?.email;
  if (accountError || !email) {
    return { success: false, error: "Couldn't find their email address." };
  }

  const invitation = await sendInvitation(adminClient, {
    email,
    fullName: profile.full_name ?? "",
    organizationId: me.organization_id,
    organizationName: await getOrganizationName(),
    inviterName: me.full_name ?? null,
    profileId: employeeId,
    createdBy: me.id,
    deliver: options?.sendEmail === true,
  });

  if (!invitation.link) {
    return { success: false, error: "Couldn't create a new link. Try again." };
  }
  return { success: true, emailSent: invitation.emailSent, inviteLink: invitation.link };
}

/** Cancels every invitation link a person still has. They stay invited; send a new one when ready. */
export async function cancelInvitationLinks(employeeId: string): Promise<EmployeeActionResult> {
  await requireAdminUser();
  if (!UUID_PATTERN.test(employeeId)) return { success: false, error: "Invitation not found." };
  const me = await getCurrentProfile();
  if (!me?.organization_id) return { success: false, error: "Not authenticated." };
  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("id, organization_id")
    .eq("id", employeeId)
    .maybeSingle();
  if (!profile || profile.organization_id !== me.organization_id) {
    return { success: false, error: "Invitation not found." };
  }
  await revokeInvitationsFor(adminClient, employeeId);
  revalidatePath("/people/invitations");
  return { success: true };
}

export async function updateEmployee(
  input: EditEmployeeInput & { id: string },
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();

  const validation = validateEditEmployeeInput(input);

  if (!validation.valid) {
    return { success: false, fieldErrors: validation.fieldErrors };
  }

  const supabase = await createClient();

  // Account safety: never let someone change their own role.
  const { data: targetForSelf } = await supabase
    .from("profiles")
    .select("role, is_active, archived_at")
    .eq("id", input.id)
    .maybeSingle();

  if (
    input.id !== admin.id &&
    targetForSelf?.role === "owner"
  ) {
    return {
      success: false,
      error: "Owner accounts cannot be edited.",
    };
  }

  if (
    validation.value.role === "owner" &&
    targetForSelf?.role !== "owner"
  ) {
    return {
      success: false,
      error: "Owner cannot be assigned through this form.",
    };
  }

  if (
    input.id === admin.id &&
    targetForSelf &&
    validation.value.role !== targetForSelf.role
  ) {
    return {
      success: false,
      error: "You cannot change your own role.",
    };
  }

  // Account safety: protect the last owner.
  if (validation.value.role !== "owner") {
    if (
      targetForSelf?.role === "owner" &&
      targetForSelf.is_active &&
      !targetForSelf.archived_at &&
      (await countActiveAdmins()) <= 1
    ) {
      return {
        success: false,
        error: "The last owner's role cannot be changed.",
      };
    }
  }

  // Email lives on auth.users, not profiles — changing it is an Admin API
  // call. email_confirm: true applies it immediately rather than sending
  // the new address a confirmation link first: the admin is making this
  // change deliberately, not the employee self-serving it.
  const adminClient = createAdminClient();
  const link = await accountFor(adminClient, input.id);
  if (!link) return { success: false, error: "Employee not found." };
  const { data: before } = await adminClient.auth.admin.getUserById(link.userId);
  const emailChanged =
    (before?.user?.email ?? "").toLowerCase() !== validation.value.email.toLowerCase();
  // The email belongs to the account; an account shared with another
  // organization is changed by its owner, in their own Settings.
  if (emailChanged && link.othersTotal > 0) {
    return {
      success: false,
      fieldErrors: { email: "This person is also a member of another organization, so only they can change their email." },
    };
  }
  const { error: authError } = emailChanged
    ? await adminClient.auth.admin.updateUserById(link.userId, { email: validation.value.email, email_confirm: true })
    : { error: null };

  if (authError) {
    if (authError.code === "email_exists") {
      return {
        success: false,
        fieldErrors: { email: "Another account already uses this email." },
      };
    }
    return { success: false, error: "Failed to update employee email." };
  }
  // An invitation sent to the old address must not let its reader in.
  if (emailChanged) await revokeInvitationsFor(adminClient, input.id);

  // date_of_birth is stored only — birthday notifications are cron-only
  // (app/api/cron/birthdays), never triggered by this profile update.
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: validation.value.fullName,
      role: validation.value.role,
      designation: validation.value.designation,
      is_remote: validation.value.isRemote,
      date_of_birth: validation.value.dateOfBirth,
      exclude_from_attendance: validation.value.excludeFromAttendance,
      is_reporting: validation.value.isReporting,
    })
    .eq("id", input.id);

  if (error) {
    return { success: false, error: "Failed to update employee." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    if (orgId) {
      void logActivity({
        orgId,
        eventType: "employee_edited",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: input.id,
        targetName: validation.value.fullName,
        entityType: "employee",
        entityId: input.id,
        entityName: validation.value.fullName,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log employee edit:", logError);
  }

  revalidateEmployeePaths(input.id);

  return { success: true };
}

export async function setEmployeeActive(
  employeeId: string,
  isActive: boolean,
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();

  // Account safety: never let an admin deactivate themselves — doing so
  // would sign them out (see the ban-based mechanism below) with no other
  // admin action available to undo it.
  if (!isActive && employeeId === admin.id) {
    return {
      success: false,
      error: "You cannot deactivate your own account.",
    };
  }

  const readClient = await createClient();

  // Account safety: protect the last administrator. Deactivating only
  // matters for this invariant when the target is currently one of the
  // active admins being counted — fetch their role first.
  if (!isActive) {
    const { data: targetProfile } = await readClient
      .from("profiles")
      .select("role")
      .eq("id", employeeId)
      .maybeSingle();

    if (targetProfile?.role === "owner" && (await countActiveAdmins()) <= 1) {
      return {
        success: false,
        error: "The last owner cannot be deactivated.",
      };
    }
  }

  const adminClient = createAdminClient();
  const access = await setAccountAccess(adminClient, employeeId, isActive, DEACTIVATION_BAN_DURATION);
  if (!access.ok) {
    return { success: false, error: "Failed to update account access." };
  }

  const supabase = await createClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", employeeId);

  if (profileError) {
    return { success: false, error: "Failed to update employee status." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const { data: target } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", employeeId)
      .maybeSingle();

    if (orgId) {
      void logActivity({
        orgId,
        eventType: isActive ? "employee_reactivated" : "employee_deactivated",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: employeeId,
        targetName: target?.full_name ?? undefined,
        entityType: "employee",
        entityId: employeeId,
        entityName: target?.full_name ?? undefined,
      });

      if (!isActive) {
        void createNotification({
          orgId,
          profileId: employeeId,
          type: "employee_deactivated",
          title: "Your account has been deactivated",
          entityType: "employee",
          entityId: employeeId,
        });
      }
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log employee status change:", logError);
  }

  revalidateEmployeePaths(employeeId);

  return { success: true };
}

// Archive: soft-removes the employee from the active org. Uses the same
// ban mechanism as deactivate (so they can't log in — see
// lib/supabase/proxy.ts and every query's use of getUser(), which
// revalidates against Supabase Auth), plus archived_at so they're
// excluded from active rosters/headcounts and distinguishable from a
// plain deactivation in the UI. Historical daily_reports rows are never
// touched — nothing here deletes or reassigns them.
export async function archiveEmployee(
  employeeId: string,
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();

  // Account safety: never let an admin archive themselves — same
  // reasoning as setEmployeeActive, since archiving also bans the account.
  if (employeeId === admin.id) {
    return { success: false, error: "You cannot archive your own account." };
  }

  const readClient = await createClient();

  // Account safety: protect the last administrator.
  const { data: targetProfile } = await readClient
    .from("profiles")
    .select("role")
    .eq("id", employeeId)
    .maybeSingle();

  if (targetProfile?.role === "owner" && (await countActiveAdmins()) <= 1) {
    return {
      success: false,
      error: "The last owner cannot be archived.",
    };
  }

  const adminClient = createAdminClient();
  const access = await setAccountAccess(adminClient, employeeId, false, DEACTIVATION_BAN_DURATION);
  if (!access.ok) {
    return { success: false, error: "Failed to archive employee account." };
  }

  const supabase = await createClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .update({ is_active: false, archived_at: new Date().toISOString() })
    .eq("id", employeeId);

  if (profileError) {
    return { success: false, error: "Failed to archive employee." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const { data: target } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", employeeId)
      .maybeSingle();

    if (orgId) {
      void logActivity({
        orgId,
        eventType: "employee_archived",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: employeeId,
        targetName: target?.full_name ?? undefined,
        entityType: "employee",
        entityId: employeeId,
        entityName: target?.full_name ?? undefined,
      });

      void createNotification({
        orgId,
        profileId: employeeId,
        type: "employee_archived",
        title: "Your account has been archived",
        entityType: "employee",
        entityId: employeeId,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log employee archive:", logError);
  }

  revalidateEmployeePaths(employeeId);
  revalidatePath("/organization/departments");
  revalidatePath("/organization/departments");

  return { success: true };
}

export async function restoreEmployee(
  employeeId: string,
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();

  const adminClient = createAdminClient();
  const access = await setAccountAccess(adminClient, employeeId, true, DEACTIVATION_BAN_DURATION);
  if (!access.ok) {
    return { success: false, error: "Failed to restore employee account." };
  }

  const supabase = await createClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .update({ is_active: true, archived_at: null })
    .eq("id", employeeId);

  if (profileError) {
    return { success: false, error: "Failed to restore employee." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const { data: target } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", employeeId)
      .maybeSingle();

    if (orgId) {
      void logActivity({
        orgId,
        eventType: "employee_restored",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: employeeId,
        targetName: target?.full_name ?? undefined,
        entityType: "employee",
        entityId: employeeId,
        entityName: target?.full_name ?? undefined,
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log employee restore:", logError);
  }

  revalidateEmployeePaths(employeeId);
  revalidatePath("/organization/departments");
  revalidatePath("/organization/departments");

  return { success: true };
}

// Permanent delete: only allowed once already archived (checked
// server-side, not just gated in the UI). Deletes the auth.users row via
// the Admin API — profiles.id -> auth.users.id and
// daily_reports.author_id -> profiles.id both cascade (on delete
// cascade, set at creation), so this removes the profile and every
// report they ever submitted in one operation. This is the one
// operation in this app that erases history rather than preserving it —
// deliberately, since it's the only way to free up their email address
// for re-inviting (an archived-but-not-deleted auth user still owns
// their email, which is exactly the problem this action exists to solve).
export async function permanentlyDeleteEmployee(
  employeeId: string,
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();
  if (employeeId === admin.id) {
    return {
      success: false,
      error: "You cannot permanently delete your own account.",
    };
  }

  const supabase = await createClient();
  const { data: profile, error: fetchError } = await supabase
    .from("profiles")
    .select("role, archived_at")
    .eq("id", employeeId)
    .maybeSingle();

  if (fetchError || !profile) {
    return { success: false, error: "Employee not found." };
  }

  if (!profile.archived_at) {
    return {
      success: false,
      error: "Only archived employees can be permanently deleted.",
    };
  }

  // Account safety: protect the last administrator. Deletion is
  // irreversible, so this checks against ALL admins (not just active
  // ones, unlike the other guards above) — even an archived admin is
  // still recoverable via restoreEmployee, and deleting the org's last one
  // would close that door for good.
  if (profile.role === "owner" && (await countAllAdmins()) <= 1) {
    return {
      success: false,
      error: "The last owner cannot be permanently deleted.",
    };
  }

  const { count: reportCount, error: reportCountError } = await supabase
    .from("daily_reports")
    .select("id", { count: "exact", head: true })
    .eq("author_id", employeeId);

  if (reportCountError) {
    return { success: false, error: "Failed to check employee reports." };
  }

  if ((reportCount ?? 0) > 0) {
    return {
      success: false,
      error:
        "This employee has submitted reports and cannot be permanently deleted. Archive them instead to preserve report history.",
    };
  }

  const adminClient = createAdminClient();
  // The account itself goes only when this was its last organization.
  const removed = await deleteProfileOrAccount(adminClient, employeeId);
  if (!removed.ok) {
    return { success: false, error: "Failed to permanently delete employee." };
  }

  // Their staff documents (contracts, IDs) go with them.
  await deleteFilesFor(adminClient, "staff_document", [employeeId]);

  revalidatePath("/people");
  revalidatePath("/organization/departments");
  revalidatePath("/organization/departments");

  return { success: true };
}

export async function assignMemberDepartments(
  memberId: string,
  departmentIds: string[],
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();

  const supabase = await createClient();

  const { data: currentRows, error: currentError } = await supabase
    .from("profile_departments")
    .select("department_id")
    .eq("profile_id", memberId);

  if (currentError) {
    return { success: false, error: "Failed to update department assignments." };
  }

  // Diff instead of wipe-and-reinsert so a failure can never leave the
  // member with no departments.
  const requested = Array.from(new Set(departmentIds));
  const current = (currentRows ?? []).map((row) => row.department_id);
  const toAdd = requested.filter((id) => !current.includes(id));
  const toRemove = current.filter((id) => !requested.includes(id));

  if (toAdd.length > 0) {
    const { error: insertError } = await supabase
      .from("profile_departments")
      .insert(
        toAdd.map((department_id) => ({
          profile_id: memberId,
          department_id,
        })),
      );

    if (insertError) {
      return { success: false, error: "Failed to update department assignments." };
    }
  }

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from("profile_departments")
      .delete()
      .eq("profile_id", memberId)
      .in("department_id", toRemove);

    if (deleteError) {
      return { success: false, error: "Failed to update department assignments." };
    }

    // Same as removeEmployeeFromDepartment: a removed member can't remain
    // a manager of that department.
    const { error: clearManagerError } = await supabase
      .from("department_managers")
      .delete()
      .in("department_id", toRemove)
      .eq("profile_id", memberId);

    if (clearManagerError) {
      console.error(
        "[departments] Failed to clear manager after membership removal:",
        clearManagerError,
      );
      return { success: false, error: "Failed to update department assignments." };
    }
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const adminClient = createAdminClient();
    const [{ data: target }, { data: depts }] = await Promise.all([
      adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", memberId)
        .maybeSingle(),
      requested.length > 0
        ? adminClient
            .from("departments")
            .select("name")
            .in("id", requested)
        : Promise.resolve({ data: [] as { name: string }[] }),
    ]);

    const deptNames = (depts ?? []).map((d) => d.name).join(", ") || "none";

    if (orgId) {
      void logActivity({
        orgId,
        eventType: "department_assigned",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: memberId,
        targetName: target?.full_name ?? undefined,
        entityType: "department",
        entityName: deptNames,
        metadata: { departmentIds: requested, added: toAdd, removed: toRemove },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log department assignment:", logError);
  }

  revalidateEmployeePaths(memberId);
  revalidatePath("/organization/departments");
  revalidatePath("/organization/departments");
  for (const departmentId of new Set([...toAdd, ...toRemove])) {
    revalidatePath(`/organization/departments/${departmentId}`);
  }

  return { success: true };
}

/**
 * Sets which departments a person manages (any number). Managing a
 * department makes them a member of it too, so the team they manage is
 * one they belong to. Nothing else about the person changes.
 */
export async function setManagedDepartments(
  memberId: string,
  departmentIds: string[],
): Promise<{ success: boolean; error?: string }> {
  const admin = await requireAdminUser();
  const supabase = await createClient();
  const wanted = [...new Set(departmentIds)];

  const [{ data: current, error: currentError }, { data: memberships }] = await Promise.all([
    supabase.from("department_managers").select("department_id").eq("profile_id", memberId),
    supabase.from("profile_departments").select("department_id").eq("profile_id", memberId),
  ]);
  if (currentError) return { success: false, error: "Failed to load what they manage." };

  const have = new Set((current ?? []).map((row) => row.department_id));
  const belongs = new Set((memberships ?? []).map((row) => row.department_id));
  const toAdd = wanted.filter((id) => !have.has(id));
  const toRemove = [...have].filter((id) => !wanted.includes(id));

  if (toAdd.length > 0) {
    const newMemberships = toAdd.filter((id) => !belongs.has(id));
    if (newMemberships.length > 0) {
      const { error } = await supabase
        .from("profile_departments")
        .insert(newMemberships.map((department_id) => ({ profile_id: memberId, department_id })));
      if (error) return { success: false, error: "Failed to add them to the department." };
    }
    const { error } = await supabase
      .from("department_managers")
      .insert(toAdd.map((department_id) => ({ profile_id: memberId, department_id })));
    if (error) return { success: false, error: "Failed to update what they manage." };
  }
  if (toRemove.length > 0) {
    const { error } = await supabase
      .from("department_managers")
      .delete()
      .eq("profile_id", memberId)
      .in("department_id", toRemove);
    if (error) return { success: false, error: "Failed to update what they manage." };
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const adminClient = createAdminClient();
    const [{ data: target }, { data: depts }] = await Promise.all([
      adminClient.from("profiles").select("full_name").eq("id", memberId).maybeSingle(),
      wanted.length > 0
        ? adminClient.from("departments").select("name").in("id", wanted)
        : Promise.resolve({ data: [] as { name: string }[] }),
    ]);
    if (orgId) {
      void logActivity({
        orgId,
        eventType: "department_edited",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: memberId,
        targetName: target?.full_name ?? undefined,
        entityType: "department",
        entityName: (depts ?? []).map((d) => d.name).join(", ") || "none",
        metadata: { action: "managers_changed", managerId: memberId, departmentIds: wanted, added: toAdd, removed: toRemove },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log managed departments:", logError);
  }

  revalidateEmployeePaths(memberId);
  revalidatePath("/organization/departments");
  revalidatePath("/people");
  for (const departmentId of new Set([...toAdd, ...toRemove])) {
    revalidatePath(`/organization/departments/${departmentId}`);
  }
  return { success: true };
}

export async function assignMemberSupervisors(
  memberId: string,
  supervisorIds: string[],
): Promise<EmployeeActionResult> {
  const admin = await requireAdminUser();

  const requested = Array.from(new Set(supervisorIds));

  if (requested.includes(memberId)) {
    return { success: false, error: "An employee cannot supervise themselves." };
  }

  const supabase = await createClient();

  const { data: currentRows, error: currentError } = await supabase
    .from("member_supervisors")
    .select("supervisor_id")
    .eq("member_id", memberId);

  if (currentError) {
    return { success: false, error: "Failed to update supervisor assignments." };
  }

  const current = (currentRows ?? []).map((row) => row.supervisor_id);
  const toAdd = requested.filter((id) => !current.includes(id));
  const toRemove = current.filter((id) => !requested.includes(id));

  if (toAdd.length > 0) {
    // Reject cycles: walk upward from each new supervisor; reaching the
    // member means the new edge would close a loop.
    const { data: edges, error: edgesError } = await createAdminClient()
      .from("member_supervisors")
      .select("member_id, supervisor_id");

    if (edgesError) {
      return { success: false, error: "Failed to update supervisor assignments." };
    }

    const supervisorsOf = new Map<string, string[]>();
    for (const edge of edges ?? []) {
      const list = supervisorsOf.get(edge.member_id) ?? [];
      list.push(edge.supervisor_id);
      supervisorsOf.set(edge.member_id, list);
    }

    const seen = new Set<string>();
    const stack = [...toAdd];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node === memberId) {
        return {
          success: false,
          error: "That would create a circular reporting line.",
        };
      }
      if (seen.has(node)) continue;
      seen.add(node);
      stack.push(...(supervisorsOf.get(node) ?? []));
    }

    const { error: insertError } = await supabase
      .from("member_supervisors")
      .insert(
        toAdd.map((supervisor_id) => ({
          member_id: memberId,
          supervisor_id,
        })),
      );

    if (insertError) {
      return { success: false, error: "Failed to update supervisor assignments." };
    }
  }

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from("member_supervisors")
      .delete()
      .eq("member_id", memberId)
      .in("supervisor_id", toRemove);

    if (deleteError) {
      return { success: false, error: "Failed to update supervisor assignments." };
    }
  }

  try {
    const { orgId, actorName } = await getActorLogContext(admin.id);
    const adminClient = createAdminClient();
    const [{ data: target }, { data: supervisors }] = await Promise.all([
      adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", memberId)
        .maybeSingle(),
      requested.length > 0
        ? adminClient
            .from("profiles")
            .select("full_name")
            .in("id", requested)
        : Promise.resolve({ data: [] as { full_name: string }[] }),
    ]);

    const supervisorNames =
      (supervisors ?? []).map((s) => s.full_name).join(", ") || "none";

    if (orgId) {
      void logActivity({
        orgId,
        eventType: "supervisor_assigned",
        actorId: admin.id,
        actorName: actorName ?? undefined,
        targetId: memberId,
        targetName: target?.full_name ?? undefined,
        entityType: "employee",
        entityName: supervisorNames,
        metadata: { supervisorIds: requested, added: toAdd, removed: toRemove },
      });

      // Skip notification when all supervisors were cleared (removal).
      if (requested.length > 0) {
        void createNotification({
          orgId,
          profileId: memberId,
          type: "supervisor_assigned",
          title: "Your supervisors have been updated",
          entityType: "employee",
          entityId: memberId,
        });
      }
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log supervisor assignment:", logError);
  }

  revalidateEmployeePaths(memberId);

  return { success: true };
}
