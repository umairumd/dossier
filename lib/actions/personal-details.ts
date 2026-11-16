"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import {
  validatePersonalDetails,
  type PersonalDetailsErrors,
} from "@/lib/validations/personal-details";
import type { PersonalDetails } from "@/types/personal-details";

type Result = { success: true } | { success: false; error: string; fieldErrors?: PersonalDetailsErrors };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toRow(value: PersonalDetails) {
  return {
    phone: value.phone,
    home_city: value.homeCity,
    emergency_contact_name: value.emergencyContactName,
    emergency_contact_relationship: value.emergencyContactRelationship,
    emergency_contact_phone: value.emergencyContactPhone,
    blood_group: value.bloodGroup,
    medical_note: value.medicalNote,
  };
}

/**
 * Saves the signed-in person's own details. Uses their own session, so
 * row-level security is what allows it: nobody can write another person's
 * row through this.
 */
export async function saveMyPersonalDetails(
  input: Partial<Record<keyof PersonalDetails, unknown>>,
  options?: { requireEmergencyContact?: boolean },
): Promise<Result> {
  const me = await getCurrentProfile();
  if (!me?.organization_id) return { success: false, error: "Not signed in." };

  const validation = validatePersonalDetails(input, {
    requireEmergencyContact: options?.requireEmergencyContact ?? false,
  });
  if (!validation.valid) {
    return { success: false, error: "Check the highlighted fields.", fieldErrors: validation.errors };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profile_personal_details")
    .upsert(
      { profile_id: me.id, organization_id: me.organization_id, ...toRow(validation.value) },
      { onConflict: "profile_id" },
    );
  if (error) {
    console.error("[personal details] save failed:", error.message);
    return { success: false, error: "Couldn't save your details. Try again." };
  }

  revalidatePath("/settings");
  revalidatePath("/");
  return { success: true };
}

/** Owners and admins: correct someone else's details. */
export async function saveEmployeePersonalDetails(
  employeeId: string,
  input: Partial<Record<keyof PersonalDetails, unknown>>,
): Promise<Result> {
  try {
    await requireAdminUser();
  } catch {
    return { success: false, error: "Only owners and admins can change this." };
  }
  const me = await getCurrentProfile();
  if (!me?.organization_id || !UUID.test(employeeId)) return { success: false, error: "Not found." };

  const validation = validatePersonalDetails(input, { requireEmergencyContact: false });
  if (!validation.valid) {
    return { success: false, error: "Check the highlighted fields.", fieldErrors: validation.errors };
  }

  // Their own session again: the insert and update policies check that the
  // person is in the same organization.
  const supabase = await createClient();
  const { error } = await supabase
    .from("profile_personal_details")
    .upsert(
      { profile_id: employeeId, organization_id: me.organization_id, ...toRow(validation.value) },
      { onConflict: "profile_id" },
    );
  if (error) {
    console.error("[personal details] admin save failed:", error.message);
    return { success: false, error: "Couldn't save those details." };
  }

  revalidatePath(`/employees/${employeeId}`);
  return { success: true };
}
