"use client";

import { useState, useTransition, type ReactElement } from "react";
import { Check, Link2, MailCheck, MailWarning, UserPlus } from "lucide-react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ChoiceButtons, Field, FieldRow } from "@/components/shared/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { inviteEmployee } from "@/lib/actions/admin/employees";
import { firstName } from "@/lib/helpers/text";
import { INVITE_LINK_DAYS } from "@/lib/invites/state";
import { cn } from "@/lib/utils";
import {
  validateInviteEmployeeInput,
  type EmployeeFieldErrors,
} from "@/lib/validations/employee";
import type { DepartmentOption } from "@/types/department";
import type { EmployeeListItem } from "@/types/employee";
import type { UserRole } from "@/types/profile";

const NONE = "__none__";

function unsetIfSentinel(value: string): string | undefined {
  if (!value || value.startsWith("__")) {
    return undefined;
  }
  return value;
}

export function InviteEmployeeDialog({
  departments,
  candidates,
  trigger,
}: {
  departments: DepartmentOption[];
  candidates: EmployeeListItem[];
  orgName?: string | null;
  trigger?: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<UserRole>("member");
  const [designation, setDesignation] = useState("");
  const [departmentId, setDepartmentId] = useState(NONE);
  const [supervisorId, setSupervisorId] = useState(NONE);
  const [isRemote, setIsRemote] = useState(false);
  const [employmentType, setEmploymentType] = useState<
    "full_time" | "part_time"
  >("full_time");
  const [fieldErrors, setFieldErrors] = useState<EmployeeFieldErrors>({});
  const [invite, setInvite] = useState<{ emailSent: boolean; link: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  const selectedDept = departments.find(
    (department) => department.id === unsetIfSentinel(departmentId),
  );

  const reset = () => {
    setEmail("");
    setFullName("");
    setRole("member");
    setDesignation("");
    setDepartmentId(NONE);
    setSupervisorId(NONE);
    setIsRemote(false);
    setEmploymentType("full_time");
    setFieldErrors({});
    setInvite(null);
    setCopied(false);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      reset();
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const input = {
      email,
      fullName,
      role,
      designation,
      departmentId: unsetIfSentinel(departmentId),
      supervisorId: unsetIfSentinel(supervisorId),
      isRemote,
      employmentType,
    };
    const validation = validateInviteEmployeeInput(input);

    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      return;
    }

    setFieldErrors({});

    startTransition(async () => {
      const result = await inviteEmployee(validation.value);

      if (!result.success) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(result.error ?? "Couldn't send the invitation.");
        return;
      }

      const emailSent = result.emailSent === true;
      setInvite({ emailSent, link: result.inviteLink ?? null });
    });
  };

  const copyLink = async () => {
    if (!invite?.link) {
      return;
    }

    try {
      await navigator.clipboard.writeText(invite.link);
      setCopied(true);
      toast.success("Invitation link copied");
    } catch {
      toast.error("Couldn't copy the link. Try again.");
    }
  };

  const dialogContent = (
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {invite ? (invite.emailSent ? "Invitation sent" : "Account created") : "Invite employee"}
          </DialogTitle>
          <DialogDescription>
            {invite
              ? invite.emailSent
                ? `${firstName(fullName) || "They"} will receive an email with a link to set up their account.`
                : "The account is ready, but we couldn't send the invitation email."
              : "We'll email them an invitation to set up their account."}
          </DialogDescription>
        </DialogHeader>

        {invite ? (
          <>
            <DialogBody>
              <div className="flex items-start gap-3 rounded-lg bg-fill-subtle p-4">
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full",
                    invite.emailSent ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn",
                  )}
                >
                  {invite.emailSent ? <MailCheck className="size-4" /> : <MailWarning className="size-4" />}
                </span>
                <div className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <span className="truncate font-medium">{email}</span>
                  <span className="text-muted-foreground">
                    {invite.emailSent
                      ? `The invitation is valid for ${INVITE_LINK_DAYS} days. You can resend it from Invitations.`
                      : invite.link
                        ? "Copy the invitation link and share it with them directly, or resend the email from Invitations."
                        : "Open Invitations to send it again."}
                  </span>
                </div>
              </div>
            </DialogBody>
            <DialogFooter>
              {invite.link ? (
                <Button
                  type="button"
                  variant={invite.emailSent ? "outline" : "default"}
                  className="flex-1 sm:flex-none"
                  onClick={copyLink}
                >
                  {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
                  {copied ? "Link copied" : "Copy invitation link"}
                </Button>
              ) : null}
              <Button
                type="button"
                variant={invite.emailSent ? "default" : "outline"}
                onClick={() => handleOpenChange(false)}
              >
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogBody>
              <FieldRow>
                <Field label="Full name" required htmlFor="invite-name" error={fieldErrors.fullName}>
                  <Input
                    id="invite-name"
                    autoFocus
                    autoComplete="off"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    aria-invalid={!!fieldErrors.fullName}
                  />
                </Field>
                <Field label="Email" required htmlFor="invite-email" error={fieldErrors.email}>
                  <Input
                    id="invite-email"
                    type="email"
                    autoComplete="off"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={!!fieldErrors.email}
                  />
                </Field>
              </FieldRow>

              <FieldRow>
                <Field label="Role" htmlFor="invite-role">
                  <Select
                    value={role}
                    onValueChange={(value) => setRole(value as UserRole)}
                  >
                    <SelectTrigger id="invite-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="member">Member</SelectItem>
                      <SelectItem value="manager">Manager</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Designation" htmlFor="invite-designation" optional>
                  <Input
                    id="invite-designation"
                    placeholder="e.g. Graphic Designer"
                    value={designation}
                    onChange={(event) => setDesignation(event.target.value)}
                  />
                </Field>
              </FieldRow>

              <FieldRow>
                <Field label="Employment type">
                  <ChoiceButtons
                    label="Employment type"
                    value={employmentType}
                    onChange={setEmploymentType}
                    options={[
                      { value: "full_time", label: "Full-time" },
                      { value: "part_time", label: "Part-time" },
                    ]}
                  />
                </Field>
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
              </FieldRow>

              <FieldRow>
                <Field
                  label="Department"
                  htmlFor="invite-department"
                  optional
                  hint={selectedDept?.manager_name ? `Manager: ${selectedDept.manager_name}` : undefined}
                >
                  <Select value={departmentId} onValueChange={setDepartmentId}>
                    <SelectTrigger id="invite-department" className="w-full">
                      <SelectValue placeholder="No department" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No department</SelectItem>
                      {departments.map((dept) => (
                        <SelectItem key={dept.id} value={dept.id}>
                          {dept.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Supervisor" htmlFor="invite-supervisor" optional>
                  <Select value={supervisorId} onValueChange={setSupervisorId}>
                    <SelectTrigger id="invite-supervisor" className="w-full">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>None</SelectItem>
                      {candidates
                        .filter((candidate) => candidate.status === "active")
                        .map((candidate) => (
                          <SelectItem key={candidate.id} value={candidate.id}>
                            {candidate.full_name}
                            {candidate.designation
                              ? ` · ${candidate.designation}`
                              : ""}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </Field>
              </FieldRow>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Sending…" : "Send invitation"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
  );

  if (trigger) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        {dialogContent}
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="size-4" />
          Invite employee
        </Button>
      </DialogTrigger>
      {dialogContent}
    </Dialog>
  );
}
