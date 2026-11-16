"use client";

import { Field, FieldRow } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { PersonalDetailsErrors } from "@/lib/validations/personal-details";
import { BLOOD_GROUPS } from "@/types/personal-details";

/** The fields as the form holds them: plain strings, "" for empty. */
export interface PersonalDetailsDraft {
  phone: string;
  homeCity: string;
  emergencyContactName: string;
  emergencyContactRelationship: string;
  emergencyContactPhone: string;
  bloodGroup: string;
  medicalNote: string;
}

export const EMPTY_DRAFT: PersonalDetailsDraft = {
  phone: "",
  homeCity: "",
  emergencyContactName: "",
  emergencyContactRelationship: "",
  emergencyContactPhone: "",
  bloodGroup: "",
  medicalNote: "",
};

export function toDraft(
  details: Partial<Record<keyof PersonalDetailsDraft, string | null>> | null | undefined,
): PersonalDetailsDraft {
  return {
    phone: details?.phone ?? "",
    homeCity: details?.homeCity ?? "",
    emergencyContactName: details?.emergencyContactName ?? "",
    emergencyContactRelationship: details?.emergencyContactRelationship ?? "",
    emergencyContactPhone: details?.emergencyContactPhone ?? "",
    bloodGroup: details?.bloodGroup ?? "",
    medicalNote: details?.medicalNote ?? "",
  };
}

const UNKNOWN = "__unknown__";

type Props = {
  value: PersonalDetailsDraft;
  onChange: (next: PersonalDetailsDraft) => void;
  errors?: PersonalDetailsErrors;
  /** Prefix for input ids, so two forms on a page don't clash. */
  idPrefix: string;
};

/** Phone and home city. */
export function ContactFields({ value, onChange, errors, idPrefix }: Props) {
  const set = (patch: Partial<PersonalDetailsDraft>) => onChange({ ...value, ...patch });
  return (
    <FieldRow>
      <Field label="Phone number" htmlFor={`${idPrefix}-phone`} optional error={errors?.phone}>
        <Input
          id={`${idPrefix}-phone`}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="e.g. 0300 1234567"
          value={value.phone}
          onChange={(event) => set({ phone: event.target.value })}
          aria-invalid={!!errors?.phone}
        />
      </Field>
      <Field label="Home city" htmlFor={`${idPrefix}-city`} optional>
        <Input
          id={`${idPrefix}-city`}
          autoComplete="address-level2"
          placeholder="e.g. Lahore"
          value={value.homeCity}
          onChange={(event) => set({ homeCity: event.target.value })}
        />
      </Field>
    </FieldRow>
  );
}

/** Emergency contact, blood group and a medical note. */
export function EmergencyFields({
  value,
  onChange,
  errors,
  idPrefix,
  contactRequired = false,
}: Props & { contactRequired?: boolean }) {
  const set = (patch: Partial<PersonalDetailsDraft>) => onChange({ ...value, ...patch });
  return (
    <>
      <FieldRow>
        <Field
          label="Emergency contact"
          htmlFor={`${idPrefix}-ec-name`}
          optional={!contactRequired}
          error={errors?.emergencyContactName}
        >
          <Input
            id={`${idPrefix}-ec-name`}
            autoComplete="off"
            placeholder="Their full name"
            value={value.emergencyContactName}
            onChange={(event) => set({ emergencyContactName: event.target.value })}
            aria-invalid={!!errors?.emergencyContactName}
          />
        </Field>
        <Field label="Relationship" htmlFor={`${idPrefix}-ec-relationship`} optional>
          <Input
            id={`${idPrefix}-ec-relationship`}
            autoComplete="off"
            placeholder="e.g. Father, Spouse"
            value={value.emergencyContactRelationship}
            onChange={(event) => set({ emergencyContactRelationship: event.target.value })}
          />
        </Field>
      </FieldRow>
      <FieldRow>
        <Field
          label="Their phone number"
          htmlFor={`${idPrefix}-ec-phone`}
          optional={!contactRequired}
          error={errors?.emergencyContactPhone}
        >
          <Input
            id={`${idPrefix}-ec-phone`}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="e.g. 0300 1234567"
            value={value.emergencyContactPhone}
            onChange={(event) => set({ emergencyContactPhone: event.target.value })}
            aria-invalid={!!errors?.emergencyContactPhone}
          />
        </Field>
        <Field label="Blood group" htmlFor={`${idPrefix}-blood`} optional error={errors?.bloodGroup}>
          <Select
            value={value.bloodGroup || UNKNOWN}
            onValueChange={(next) => set({ bloodGroup: next === UNKNOWN ? "" : next })}
          >
            <SelectTrigger id={`${idPrefix}-blood`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNKNOWN}>Not sure</SelectItem>
              {BLOOD_GROUPS.map((group) => (
                <SelectItem key={group} value={group}>
                  {group}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </FieldRow>
      <Field
        label="Anything we should know in an emergency"
        htmlFor={`${idPrefix}-medical`}
        optional
        hint="Allergies, conditions or medication. Leave empty if there is nothing."
      >
        <Textarea
          id={`${idPrefix}-medical`}
          rows={2}
          maxLength={500}
          value={value.medicalNote}
          onChange={(event) => set({ medicalNote: event.target.value })}
        />
      </Field>
    </>
  );
}
