"use client";

import { DateField, toDateKey } from "@/components/shared/date-picker";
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
import { Input } from "@/components/ui/input";
import { ChoiceButtons, Field, FieldRow, ToggleRow } from "@/components/shared/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmployeeStatusBadge } from "@/components/admin/employee-status-badge";
import { updateEmployee } from "@/lib/actions/admin/employees";
import {
  validateEditEmployeeInput,
  type EmployeeFieldErrors,
} from "@/lib/validations/employee";
import type { EmployeeListItem } from "@/types/employee";
import type { UserRole } from "@/types/profile";

interface EditEmployeeDialogProps {
  employee: EmployeeListItem;
  isSelf: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditEmployeeDialog({
  employee,
  isSelf,
  open,
  onOpenChange,
}: EditEmployeeDialogProps) {
  const [email, setEmail] = useState(employee.email ?? "");
  const [fullName, setFullName] = useState(employee.full_name);
  const [role, setRole] = useState<UserRole>(employee.role);
  const [designation, setDesignation] = useState(employee.designation ?? "");
  const [isRemote, setIsRemote] = useState(employee.is_remote ?? false);
  const [excludeFromAttendance, setExcludeFromAttendance] = useState(
    employee.exclude_from_attendance ?? false,
  );
  const [excludeFromReporting, setExcludeFromReporting] = useState(
    !(employee.is_reporting ?? true),
  );
  const [dateOfBirth, setDateOfBirth] = useState(
    employee.date_of_birth ?? "",
  );
  const [fieldErrors, setFieldErrors] = useState<EmployeeFieldErrors>({});
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) {
      setEmail(employee.email ?? "");
      setFullName(employee.full_name);
      setRole(employee.role);
      setDesignation(employee.designation ?? "");
      setIsRemote(employee.is_remote ?? false);
      setExcludeFromAttendance(employee.exclude_from_attendance ?? false);
      setExcludeFromReporting(!(employee.is_reporting ?? true));
      setDateOfBirth(employee.date_of_birth ?? "");
      setFieldErrors({});
    }
  };

  // Nothing to save until something differs from what is stored.
  const dirty =
    email !== (employee.email ?? "") ||
    fullName !== employee.full_name ||
    role !== employee.role ||
    designation !== (employee.designation ?? "") ||
    isRemote !== (employee.is_remote ?? false) ||
    excludeFromAttendance !== (employee.exclude_from_attendance ?? false) ||
    excludeFromReporting !== !(employee.is_reporting ?? true) ||
    dateOfBirth !== (employee.date_of_birth ?? "");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const input = {
      email,
      fullName,
      role,
      designation,
      isRemote,
      excludeFromAttendance,
      isReporting: !excludeFromReporting,
      dateOfBirth: dateOfBirth.trim() || null,
    };
    const validation = validateEditEmployeeInput(input);

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      return;
    }

    setFieldErrors({});

    startTransition(async () => {
      const result = await updateEmployee({ id: employee.id, ...input });

      if (!result.success) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(result.error ?? "Couldn't update employee.");
        return;
      }

      toast.success("Employee updated.");
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit employee</DialogTitle>
          <DialogDescription>
            <span className="flex items-center gap-2">
              {employee.email ?? employee.full_name}
              <EmployeeStatusBadge status={employee.status} />
            </span>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <DialogBody>
            <FieldRow>
              <Field label="Full name" required htmlFor={`edit-name-${employee.id}`} error={fieldErrors.fullName}>
                <Input
                  id={`edit-name-${employee.id}`}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  aria-invalid={!!fieldErrors.fullName}
                />
              </Field>
              <Field
                label="Role"
                htmlFor={`edit-role-${employee.id}`}
                hint={isSelf ? "You can't change your own role." : undefined}
              >
                <Select
                  value={role}
                  onValueChange={(value) => setRole(value as UserRole)}
                  disabled={isSelf}
                >
                  <SelectTrigger id={`edit-role-${employee.id}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {employee.role === "owner" && (
                      <SelectItem value="owner">Owner</SelectItem>
                    )}
                    <SelectItem value="member">Member</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </FieldRow>

            <Field label="Email" required htmlFor={`edit-email-${employee.id}`} error={fieldErrors.email}>
              <Input
                id={`edit-email-${employee.id}`}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={!!fieldErrors.email}
              />
            </Field>

            <FieldRow>
              <Field label="Designation" htmlFor={`edit-designation-${employee.id}`} optional>
                <Input
                  id={`edit-designation-${employee.id}`}
                  placeholder="e.g. Graphic Designer"
                  value={designation}
                  onChange={(event) => setDesignation(event.target.value)}
                />
              </Field>
              <Field label="Date of birth" htmlFor={`edit-dob-${employee.id}`} optional>
                <DateField
                  id={`edit-dob-${employee.id}`}
                  birthday
                  clearable
                  placeholder="Not set"
                  value={dateOfBirth}
                  onChange={setDateOfBirth}
                  max={toDateKey(new Date())}
                />
              </Field>
            </FieldRow>

            <Field label="Work location">
              <ChoiceButtons
                label="Work location"
                value={isRemote ? "remote" : "onsite"}
                onChange={(value) => setIsRemote(value === "remote")}
                options={[
                  { value: "onsite", label: "On-site" },
                  { value: "remote", label: "Remote" },
                ]}
              />
            </Field>

            <div className="flex flex-col divide-y divide-line rounded-lg border border-line px-3 py-3">
              <ToggleRow
                label="Leave out of attendance"
                description="They won't appear in the attendance sheet."
                checked={excludeFromAttendance}
                onCheckedChange={setExcludeFromAttendance}
              />
              <ToggleRow
                label="Leave out of daily reports"
                description="They won't be expected to submit a report or counted in completion."
                checked={excludeFromReporting}
                onCheckedChange={setExcludeFromReporting}
              />
            </div>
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
            <Button type="submit" disabled={isPending || !dirty}>
              {isPending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
