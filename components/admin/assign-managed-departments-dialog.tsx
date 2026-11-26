"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { setManagedDepartments } from "@/lib/actions/admin/employees";
import type { EmployeeListItem } from "@/types/employee";
import type { DepartmentOption } from "@/types/department";

/** Which departments this person manages. Same shape as AssignDepartmentsDialog. */
export function AssignManagedDepartmentsDialog({
  employee,
  departments,
  open,
  onOpenChange,
}: {
  employee: EmployeeListItem;
  departments: DepartmentOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(employee.managed_department_ids);
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) setSelectedIds(employee.managed_department_ids);
  };

  const handleSave = () => {
    startTransition(async () => {
      const result = await setManagedDepartments(employee.id, selectedIds);
      if (!result.success) {
        toast.error(result.error ?? "Couldn't update what they manage.");
        return;
      }
      toast.success(selectedIds.length === 0 ? "No longer manages a department." : "Managed departments updated.");
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manages departments</DialogTitle>
          <DialogDescription>
            {employee.full_name} · a manager sees the department&apos;s reports, attendance and tasks, and approves its leave.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {departments.length === 0 ? (
            <EmptyState size="sm" icon={<Building2 className="size-4" />} title="No departments created yet." />
          ) : (
            <div className="flex flex-col gap-2">
              {departments.map((department) => {
                const checkboxId = `manages-${employee.id}-${department.id}`;
                return (
                  <div key={department.id} className="flex items-center gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={selectedIds.includes(department.id)}
                      onCheckedChange={(checked) =>
                        setSelectedIds((current) =>
                          checked === true ? [...current, department.id] : current.filter((id) => id !== department.id),
                        )
                      }
                    />
                    <Label htmlFor={checkboxId}>{department.name}</Label>
                  </div>
                );
              })}
            </div>
          )}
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
