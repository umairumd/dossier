"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditEmployeeDialog } from "@/components/admin/edit-employee-dialog";
import type { EmployeeListItem } from "@/types/employee";

// "Edit" on the Details card of an employee's profile: the same form as the
// Employees list, so details can be changed without leaving the profile.
export function DetailsEditButton({ employee, isSelf }: { employee: EmployeeListItem; isSelf: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="xs" onClick={() => setOpen(true)} className="text-muted-foreground">
        <Pencil aria-hidden />
        Edit
      </Button>
      <EditEmployeeDialog employee={employee} isSelf={isSelf} open={open} onOpenChange={setOpen} />
    </>
  );
}
