"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createOrganization } from "@/lib/actions/organizations";

/** Start another organization under this account; you become its owner and switch to it. */
export function NewOrganizationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const result = await createOrganization({ name });
      if (result && !result.ok) toast.error(result.error);
    });

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) setName(""); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New organization</DialogTitle>
          <DialogDescription>
            A separate workspace with its own people, reports, clients and settings. You&apos;ll be its owner, and your account can switch between organizations from this menu.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <Field label="Name" htmlFor="new-org-name" required>
            <Input id="new-org-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Studio" maxLength={80} autoFocus onKeyDown={(e) => { if (e.key === "Enter" && name.trim().length >= 2) submit(); }} />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending || name.trim().length < 2}>{pending ? "Creating…" : "Create and switch"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
