"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { createClient } from "@/lib/actions/clients/clients";
import type { ClientManager } from "@/lib/clients/types";
import { ClientFields, EMPTY_CLIENT, toClientInput, type ClientFormValues } from "./client-form";

export function NewClientDialog({ candidates, canAdd }: { candidates: ClientManager[]; canAdd: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<ClientFormValues>(EMPTY_CLIENT);
  const [managerIds, setManagerIds] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  if (!canAdd) return null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setValues(EMPTY_CLIENT);
      setManagerIds([]);
    }
  };

  const submit = () => {
    if (!values.name.trim()) {
      toast.error("Give the client a name.");
      return;
    }
    startTransition(async () => {
      const result = await createClient(toClientInput(values), managerIds);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Client added.");
      setOpen(false);
      router.push(`/clients/${result.id}`);
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus data-icon="inline-start" />
          New client
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New client</DialogTitle>
          <DialogDescription>The basics now; the intake, files and feedback come on the client&apos;s page.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[70vh] overflow-y-auto">
          <ClientFields values={values} onChange={setValues} idPrefix="new-client" />
          <div className="flex flex-col gap-2">
            <p className="field-label">Crew</p>
            {candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active people to pick from.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {candidates.map((person) => {
                  const checkboxId = `new-client-manager-${person.id}`;
                  return (
                    <div key={person.id} className="flex items-center gap-2">
                      <Checkbox
                        id={checkboxId}
                        checked={managerIds.includes(person.id)}
                        onCheckedChange={(checked) =>
                          setManagerIds((current) => (checked === true ? [...current, person.id] : current.filter((id) => id !== person.id)))
                        }
                      />
                      <Label htmlFor={checkboxId} className="flex items-center gap-2 font-normal">
                        <MemberAvatar userId={person.id} name={person.full_name} avatar={person.avatar} size="sm" />
                        {person.full_name}
                      </Label>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-xs text-muted-foreground">Optional now. They join as leads and are told; give Vault and Invoices per person under Crew afterwards.</p>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isPending}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={isPending}>{isPending ? "Adding…" : "Add client"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
