"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogBody,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/shared/form-field";
import {
  setDepartmentManagers,
  updateDepartmentName,
} from "@/lib/actions/admin/departments";
import {
  validateDepartmentName,
  type DepartmentFieldErrors,
} from "@/lib/validations/department";
import type { DepartmentListItem, ManagerCandidate } from "@/types/department";

interface EditDepartmentDialogProps {
  department: DepartmentListItem;
  managerCandidates: ManagerCandidate[];
  managerNote?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditDepartmentDialog({
  department,
  managerCandidates,
  managerNote,
  open,
  onOpenChange,
}: EditDepartmentDialogProps) {
  const [name, setName] = useState(department.name);
  const initialManagerIds = department.managers.map((manager) => manager.id);
  const [managerIds, setManagerIds] = useState<string[]>(initialManagerIds);
  const [fieldErrors, setFieldErrors] = useState<DepartmentFieldErrors>({});
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) {
      setName(department.name);
      setManagerIds(department.managers.map((manager) => manager.id));
      setFieldErrors({});
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const validation = validateDepartmentName(name);
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      return;
    }
    setFieldErrors({});

    startTransition(async () => {
      const nameResult = await updateDepartmentName(department.id, name);
      if (!nameResult.success) {
        setFieldErrors(nameResult.fieldErrors ?? {});
        toast.error(nameResult.error ?? "Couldn't update department.");
        return;
      }

      const changed =
        managerIds.length !== initialManagerIds.length ||
        managerIds.some((id) => !initialManagerIds.includes(id));
      if (changed) {
        const managerResult = await setDepartmentManagers(department.id, managerIds);
        if (!managerResult.success) {
          toast.error(managerResult.error ?? "Couldn't update managers.");
          return;
        }
      }

      toast.success("Department updated.");
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit department</DialogTitle>
          <DialogDescription>
            Update the name or change who manages it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <DialogBody>
            <Field label="Name" required htmlFor={`department-name-${department.id}`} error={fieldErrors.name}>
              <Input
                id={`department-name-${department.id}`}
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={!!fieldErrors.name}
              />
            </Field>

            <Field
              label="Managers"
              hint={managerNote || "Any number. Managers see the department's reports, attendance and tasks, and approve its leave."}
            >
              {managerCandidates.length === 0 ? (
                <p className="text-sm text-muted-foreground">No one to choose from yet.</p>
              ) : (
                <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
                  {managerCandidates.map((candidate) => {
                    const checkboxId = `dept-manager-${department.id}-${candidate.id}`;
                    return (
                      <div key={candidate.id} className="flex items-center gap-2">
                        <Checkbox
                          id={checkboxId}
                          checked={managerIds.includes(candidate.id)}
                          onCheckedChange={(checked) =>
                            setManagerIds((current) =>
                              checked === true
                                ? [...current, candidate.id]
                                : current.filter((id) => id !== candidate.id),
                            )
                          }
                        />
                        <Label htmlFor={checkboxId}>{candidate.full_name}</Label>
                      </div>
                    );
                  })}
                </div>
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
