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

export const CLIENT_ACCESS_LABELS: Record<ClientAccess, string> = {
  none: "No access",
  assigned: "Assigned clients only",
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
  const [clientAccess, setClientAccess] = useState<ClientAccess>(employee.client_access);
  const [finance, setFinance] = useState(employee.finance);
  const [documents, setDocuments] = useState(employee.documents);
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) {
      setClientAccess(employee.client_access);
      setFinance(employee.finance);
      setDocuments(employee.documents);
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

  const off = clientAccess === "none";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Client access</DialogTitle>
          <DialogDescription>
            {employee.full_name} · what they can open in the Clients workspace. Pricing, internal notes and the vault stay with owners, admins and the client&apos;s account managers.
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
                <SelectItem value="none">{CLIENT_ACCESS_LABELS.none}</SelectItem>
                <SelectItem value="assigned">{CLIENT_ACCESS_LABELS.assigned}</SelectItem>
                <SelectItem value="all">{CLIENT_ACCESS_LABELS.all}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Assigned means the clients they are an account manager of.</p>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox id={`finance-${employee.id}`} checked={finance} disabled={off} onCheckedChange={(c) => setFinance(c === true)} />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor={`finance-${employee.id}`}>Finance</Label>
              <p className="text-xs text-muted-foreground">Invoices and billing settings, for the clients they can see.</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox id={`documents-${employee.id}`} checked={documents} disabled={off} onCheckedChange={(c) => setDocuments(c === true)} />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor={`documents-${employee.id}`}>Proposals</Label>
              <p className="text-xs text-muted-foreground">Proposals and agreements (the Proposals section), for the clients they can see.</p>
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
