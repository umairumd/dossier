"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { updateClient } from "@/lib/actions/clients/clients";
import type { ClientRow } from "@/lib/clients/types";
import { ClientFields, toClientInput, type ClientFormValues } from "./client-form";

function valuesOf(client: ClientRow): ClientFormValues {
  return {
    name: client.name,
    status: client.status,
    contactName: client.contactName ?? "",
    email: client.email ?? "",
    phone: client.phone ?? "",
    website: client.website ?? "",
    location: client.location ?? "",
    currency: client.currency,
    services: client.services.join(", "),
    summary: client.summary ?? "",
    startedOn: client.startedOn ?? "",
  };
}

export function EditClientDialog({ client, open, onOpenChange }: { client: ClientRow; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [values, setValues] = useState<ClientFormValues>(() => valuesOf(client));
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) setValues(valuesOf(client));
  };

  const submit = () => {
    if (!values.name.trim()) {
      toast.error("The client needs a name.");
      return;
    }
    startTransition(async () => {
      const result = await updateClient(client.id, toClientInput(values));
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Client saved.");
      onOpenChange(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit client</DialogTitle>
          <DialogDescription>Contact details, services and status.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[70vh] overflow-y-auto">
          <ClientFields values={values} onChange={setValues} idPrefix={`edit-client-${client.id}`} expanded />
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={isPending}>{isPending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
