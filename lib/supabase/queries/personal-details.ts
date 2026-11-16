import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import type { BloodGroup, PersonalDetails } from "@/types/personal-details";

const COLUMNS =
  "phone, home_city, emergency_contact_name, emergency_contact_relationship, emergency_contact_phone, blood_group, medical_note";

type Row = {
  phone: string | null;
  home_city: string | null;
  emergency_contact_name: string | null;
  emergency_contact_relationship: string | null;
  emergency_contact_phone: string | null;
  blood_group: string | null;
  medical_note: string | null;
};

function fromRow(row: Row): PersonalDetails {
  return {
    phone: row.phone,
    homeCity: row.home_city,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactRelationship: row.emergency_contact_relationship,
    emergencyContactPhone: row.emergency_contact_phone,
    bloodGroup: row.blood_group as BloodGroup | null,
    medicalNote: row.medical_note,
  };
}

/** The signed-in person's own details. Null when they have not given any. */
export const getMyPersonalDetails = cache(async (): Promise<PersonalDetails | null> => {
  const user = await getAuthUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_personal_details")
    .select(COLUMNS)
    .eq("profile_id", user.id)
    .maybeSingle();
  return data ? fromRow(data as Row) : null;
});

/**
 * Someone else's details, for owners and admins. Row-level security decides:
 * anyone else simply gets null.
 */
export async function getPersonalDetailsFor(profileId: string): Promise<PersonalDetails | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_personal_details")
    .select(COLUMNS)
    .eq("profile_id", profileId)
    .maybeSingle();
  return data ? fromRow(data as Row) : null;
}

/**
 * A team member's phone number, and nothing else. The caller must already
 * have checked that the viewer manages or supervises this person.
 */
export async function getTeamMemberPhone(profileId: string): Promise<string | null> {
  const { data } = await createAdminClient()
    .from("profile_personal_details")
    .select("phone")
    .eq("profile_id", profileId)
    .maybeSingle();
  return (data?.phone as string | null | undefined) ?? null;
}
