export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

/** Private details a person gives at onboarding or later in Settings. */
export interface PersonalDetails {
  phone: string | null;
  homeCity: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  bloodGroup: BloodGroup | null;
  medicalNote: string | null;
}

export const EMPTY_PERSONAL_DETAILS: PersonalDetails = {
  phone: null,
  homeCity: null,
  emergencyContactName: null,
  emergencyContactRelationship: null,
  emergencyContactPhone: null,
  bloodGroup: null,
  medicalNote: null,
};

/** True once someone can be reached in an emergency. */
export function hasEmergencyContact(details: PersonalDetails | null | undefined): boolean {
  return Boolean(details?.emergencyContactName?.trim() && details?.emergencyContactPhone?.trim());
}
