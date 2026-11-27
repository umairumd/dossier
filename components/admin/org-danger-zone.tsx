"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, SettingsSection } from "@/components/shared/settings-section";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteOrganization } from "@/lib/actions/organizations";

/** Owners only: delete the whole organization. */
export function OrgDangerZone({ organizationName }: { organizationName: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();
  const remove = () =>
    startTransition(async () => {
      const result = await deleteOrganization({ confirmName: typed });
      if (result && !result.ok) toast.error(result.error);
    });
  return (
    <SettingsSection
      title="Delete organization"
      description="Removes this organization and everything in it: people, reports, attendance, clients, invoices, files. There is no undo and no export afterwards, so export what you need first."
    >
      <Button variant="destructive" className="self-start" onClick={() => { setTyped(""); setOpen(true); }}>
        <Trash2 data-icon="inline-start" />
        Delete {organizationName}…
      </Button>
      <AlertDialog open={open} onOpenChange={(o) => (o ? null : setOpen(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {organizationName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Everyone in it loses access at once. Members who also belong to other organizations keep those. Type the organization&apos;s name to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field label="Organization name" htmlFor="confirm-org-name">
            <Input id="confirm-org-name" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={organizationName} autoComplete="off" />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending || typed.trim() !== organizationName.trim()} onClick={(e) => { e.preventDefault(); remove(); }}>
              {pending ? "Deleting…" : "Delete for good"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
