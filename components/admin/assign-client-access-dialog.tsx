"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setPersonGrants } from "@/lib/actions/clients/grants";
import type { EmployeeListItem } from "@/types/employee";

type ClientAccess = EmployeeListItem["client_access"];

// Being on a client's crew is enough to see it, so "none" and "assigned"
// both mean "the clients they are on the crew of".
export const CLIENT_ACCESS_LABELS: Record<ClientAccess, string> = {
  none: "Only their crews",
  assigned: "Only their crews",
  all: "All clients",
};

/** What a member may see in the Clients workspace. Owners and admins always see everything. */
export function AssignClientAccessDialog({
  employee,
  open,
  onOpenChange,
}: {
  employee: EmployeeListItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [clientAccess, setClientAccess] = useState<ClientAccess>(employee.client_access === "all" ? "all" : "assigned");
  const [finance, setFinance] = useState(employee.finance);
  // Kept as it is: proposals now follow the client (anyone who sees it).
  const documents = employee.documents;
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) {
      setClientAccess(employee.client_access === "all" ? "all" : "assigned");
      setFinance(employee.finance);
    }
  };

  const handleSave = () => {
    startTransition(async () => {
      const result = await setPersonGrants(employee.id, { clientAccess, finance, documents });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Client access updated.");
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Client access</DialogTitle>
          <DialogDescription>
            {employee.full_name} · across all clients. Per client (the crew, the vault, invoices) is set on each client under Crew. Owners and admins always see everything.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`client-access-${employee.id}`}>Clients</Label>
            <Select value={clientAccess} onValueChange={(value) => setClientAccess(value as ClientAccess)}>
              <SelectTrigger id={`client-access-${employee.id}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="assigned">{CLIENT_ACCESS_LABELS.assigned}</SelectItem>
                <SelectItem value="all">{CLIENT_ACCESS_LABELS.all}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Only their crews: the clients they are put on. All clients: every client, without being on its crew.</p>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox id={`finance-${employee.id}`} checked={finance} onCheckedChange={(c) => setFinance(c === true)} />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor={`finance-${employee.id}`}>Finance on every client</Label>
              <p className="text-xs text-muted-foreground">Every invoice of the clients they see, and the billing settings. For someone like an accountant; otherwise give Invoices per client in its crew.</p>
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave} disabled={isPending}>
            {isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
