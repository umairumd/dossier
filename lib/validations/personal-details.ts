import { BLOOD_GROUPS, type BloodGroup, type PersonalDetails } from "@/types/personal-details";

export type PersonalDetailsErrors = Partial<Record<keyof PersonalDetails, string>>;

// Digits with the usual separators and an optional leading +.
const PHONE = /^\+?[0-9][0-9\s().-]{4,28}$/;

function clean(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed ? trimmed.slice(0, max) : null;
}

export function validatePersonalDetails(
  input: Partial<Record<keyof PersonalDetails, unknown>>,
  options: { requireEmergencyContact: boolean },
): { valid: true; value: PersonalDetails } | { valid: false; errors: PersonalDetailsErrors } {
  const errors: PersonalDetailsErrors = {};
  const phone = clean(input.phone, 30);
  const emergencyContactPhone = clean(input.emergencyContactPhone, 30);
  const emergencyContactName = clean(input.emergencyContactName, 120);
  const bloodRaw = clean(input.bloodGroup, 3);
  const bloodGroup = (BLOOD_GROUPS as readonly string[]).includes(bloodRaw ?? "")
    ? (bloodRaw as BloodGroup)
    : null;

  if (phone && !PHONE.test(phone)) errors.phone = "Enter a phone number, digits only.";
  if (emergencyContactPhone && !PHONE.test(emergencyContactPhone)) {
    errors.emergencyContactPhone = "Enter a phone number, digits only.";
  }
  if (bloodRaw && !bloodGroup) errors.bloodGroup = "Choose a blood group from the list.";
  if (options.requireEmergencyContact) {
    if (!emergencyContactName) errors.emergencyContactName = "Who should we call?";
    if (!emergencyContactPhone) errors.emergencyContactPhone = "Add their phone number.";
  } else if (Boolean(emergencyContactName) !== Boolean(emergencyContactPhone)) {
    // Half a contact is no use in an emergency.
    if (!emergencyContactName) errors.emergencyContactName = "Add their name too.";
    else errors.emergencyContactPhone = "Add their phone number too.";
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };
  return {
    valid: true,
    value: {
      phone,
      homeCity: clean(input.homeCity, 80),
      emergencyContactName,
      emergencyContactRelationship: clean(input.emergencyContactRelationship, 60),
      emergencyContactPhone,
      bloodGroup,
      medicalNote: clean(input.medicalNote, 500),
    },
  };
}
