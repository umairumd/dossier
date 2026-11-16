"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ContactFields,
  EmergencyFields,
  toDraft,
  type PersonalDetailsDraft,
} from "@/components/personal/personal-details-fields";
import { SaveBar, SettingsSection } from "@/components/shared/settings-section";
import { saveMyPersonalDetails } from "@/lib/actions/personal-details";
import type { PersonalDetailsErrors } from "@/lib/validations/personal-details";
import type { PersonalDetails } from "@/types/personal-details";

export function PersonalDetailsForm({ initial }: { initial: PersonalDetails | null }) {
  const [saved, setSaved] = useState<PersonalDetailsDraft>(() => toDraft(initial));
  const [draft, setDraft] = useState<PersonalDetailsDraft>(() => toDraft(initial));
  const [errors, setErrors] = useState<PersonalDetailsErrors>({});
  const [isPending, startTransition] = useTransition();

  const dirty = (Object.keys(draft) as (keyof PersonalDetailsDraft)[]).some(
    (key) => draft[key].trim() !== saved[key].trim(),
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveMyPersonalDetails(draft);
      if (!result.success) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setErrors({});
      setSaved(draft);
      toast.success("Personal details saved.");
    });
  };

  return (
    <SettingsSection
      title="Personal details"
      description="How to reach you, and who to call in an emergency. Only you, the owner and admins can see this. Your manager can see your phone number."
      onSubmit={handleSubmit}
      footer={
        <SaveBar
          dirty={dirty}
          pending={isPending}
          onReset={() => {
            setDraft(saved);
            setErrors({});
          }}
        />
      }
    >
      <ContactFields value={draft} onChange={setDraft} errors={errors} idPrefix="settings-pd" />
      <EmergencyFields value={draft} onChange={setDraft} errors={errors} idPrefix="settings-pd" />
    </SettingsSection>
  );
}
