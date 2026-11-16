"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  ContactFields,
  EmergencyFields,
  toDraft,
  type PersonalDetailsDraft,
} from "@/components/personal/personal-details-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveEmployeePersonalDetails } from "@/lib/actions/personal-details";
import type { PersonalDetailsErrors } from "@/lib/validations/personal-details";
import type { PersonalDetails } from "@/types/personal-details";

function Item({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="field-label">{label}</p>
      <p className={value ? "text-sm font-medium break-words" : "text-sm text-muted-foreground"}>
        {value || "Not given"}
      </p>
    </div>
  );
}

/** Owners and admins: a person's private details, with a way to correct them. */
export function PersonalDetailsCard({
  employeeId,
  firstName,
  details,
}: {
  employeeId: string;
  firstName: string;
  details: PersonalDetails | null;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PersonalDetailsDraft>(() => toDraft(details));
  const [errors, setErrors] = useState<PersonalDetailsErrors>({});
  const [isPending, startTransition] = useTransition();

  const contact = [details?.emergencyContactName, details?.emergencyContactRelationship]
    .filter(Boolean)
    .join(" · ");

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setDraft(toDraft(details));
      setErrors({});
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveEmployeePersonalDetails(employeeId, draft);
      if (!result.success) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success("Personal details saved.");
      setOpen(false);
    });
  };

  return (
    <Card>
      <CardTitleHeader
        title="Personal details"
        aside={
          <Button type="button" variant="ghost" size="sm" className="-my-1 h-7 gap-1.5 px-2" onClick={() => handleOpenChange(true)}>
            <Pencil className="size-3.5" />
            Edit
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          <Item label="Phone" value={details?.phone} />
          <Item label="Home city" value={details?.homeCity} />
          <Item label="Emergency contact" value={contact || null} />
          <Item label="Emergency phone" value={details?.emergencyContactPhone} />
          <Item label="Blood group" value={details?.bloodGroup} />
          <div className="sm:col-span-2 lg:col-span-3">
            <Item label="Medical note" value={details?.medicalNote} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Only owners, admins and {firstName} can see this. Their manager sees the phone number.
        </p>
      </CardContent>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Personal details</DialogTitle>
            <DialogDescription>Correct or fill in {firstName}&apos;s details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <DialogBody>
              <ContactFields value={draft} onChange={setDraft} errors={errors} idPrefix={`pd-${employeeId}`} />
              <EmergencyFields value={draft} onChange={setDraft} errors={errors} idPrefix={`pd-${employeeId}`} />
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
