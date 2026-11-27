"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { setClientManagers } from "@/lib/actions/clients/clients";
import type { ClientManager, ClientRow } from "@/lib/clients/types";

export function ClientManagersDialog({ client, candidates, open, onOpenChange }: { client: ClientRow; candidates: ClientManager[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [ids, setIds] = useState<string[]>(() => client.managers.map((m) => m.id));
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) setIds(client.managers.map((m) => m.id));
  };

  const save = () =>
    startTransition(async () => {
      const result = await setClientManagers(client.id, ids);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Account managers updated.");
      onOpenChange(false);
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Account managers</DialogTitle>
          <DialogDescription>{client.name} · they see pricing, internal notes and the vault, and the client shows under their assigned clients.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active people to pick from.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {candidates.map((person) => {
                const checkboxId = `managers-${client.id}-${person.id}`;
                return (
                  <div key={person.id} className="flex items-center gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={ids.includes(person.id)}
                      onCheckedChange={(checked) => setIds((current) => (checked === true ? [...current, person.id] : current.filter((id) => id !== person.id)))}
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
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>Cancel</Button>
          <Button type="button" onClick={save} disabled={isPending}>{isPending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
