"use client";

import { useState, useTransition, type ReactElement } from "react";
import { Copy, UserPlus } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { inviteEmployee } from "@/lib/actions/admin/employees";
import {
  validateInviteEmployeeInput,
  type EmployeeFieldErrors,
} from "@/lib/validations/employee";
import type { DepartmentOption } from "@/types/department";
import type { EmployeeListItem } from "@/types/employee";
import type { UserRole } from "@/types/profile";
import { cn } from "@/lib/utils";

const NONE = "__none__";

function SegmentedOption({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex-1 rounded-md border px-3 py-2 text-sm",
        selected
          ? "border-primary bg-primary/10 text-primary"
          : "border-border text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

function unsetIfSentinel(value: string): string | undefined {
  if (!value || value.startsWith("__")) {
    return undefined;
  }
  return value;
}

export function InviteEmployeeDialog({
  departments,
  candidates,
  orgName,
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
      if (emailSent) toast.success(`Invitation emailed to ${email}.`);
      else toast.warning("Account created, but the email wasn't sent. Share the link instead.");
      setInvite({ emailSent, link: result.inviteLink ?? null });
    });
  };

  const copyLink = async () => {
    if (!invite?.link) {
      return;
    }

    try {
      await navigator.clipboard.writeText(invite.link);
      toast.success("Link copied");
    } catch {
      toast.error("Failed to copy to clipboard.");
    }
  };

  const copyMessage = async () => {
    if (!invite?.link) {
      return;
    }

    const organization = orgName?.trim() || "the organization";
    const message = [
      `Hi ${fullName},`,
      ``,
      `You've been invited to join ${organization} on Dossier.`,
      ``,
      `Open this link to choose your password and sign in:`,
      invite.link,
      ``,
      `The link works once and expires in 24 hours.`,
      ``,
      `Welcome to the team!`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      toast.success("Message copied");
    } catch {
      toast.error("Failed to copy to clipboard.");
    }
  };

  const dialogContent = (
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {invite ? "Employee invited" : "Invite employee"}
          </DialogTitle>
          <DialogDescription>
            {invite
              ? invite.emailSent
                ? `We emailed ${email} a link to choose a password and sign in.`
                : `The account is ready, but the email to ${email} wasn't sent. Share the link below yourself.`
              : "They get an email with a one-time link to choose a password and sign in."}
          </DialogDescription>
        </DialogHeader>

        {invite ? (
          <>
            <DialogBody>
              {invite.link ? (
                <div className="flex flex-col gap-2 rounded-lg bg-fill-subtle p-4 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">
                      {invite.emailSent ? "Or share this link" : "Invitation link"}
                    </span>
                    <button
                      type="button"
                      onClick={copyLink}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Copy link"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </div>
                  <span className="min-w-0 break-all font-mono text-xs">{invite.link}</span>
                </div>
              ) : null}
              <p className="text-sm text-muted-foreground">
                The link works once and expires in 24 hours. You can send a new
                one from Invitations.
              </p>
            </DialogBody>
            <DialogFooter>
              {invite.link ? (
                <Button
                  type="button"
                  variant={invite.emailSent ? "outline" : "default"}
                  className="flex-1 sm:flex-none"
                  onClick={copyMessage}
                >
                  {copied ? "Copied" : "Copy message"}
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
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invite-name">Full Name</Label>
                  <Input
                    id="invite-name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    aria-invalid={!!fieldErrors.fullName}
                  />
                  {fieldErrors.fullName && (
                    <p className="text-sm text-destructive">
                      {fieldErrors.fullName}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invite-email">Email</Label>
                  <Input
                    id="invite-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={!!fieldErrors.email}
                  />
                  {fieldErrors.email && (
                    <p className="text-sm text-destructive">{fieldErrors.email}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>Role</Label>
                  <Select
                    value={role}
                    onValueChange={(value) => setRole(value as UserRole)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="member">Member</SelectItem>
                      <SelectItem value="manager">Manager</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Employment Type</Label>
                  <div className="flex gap-2">
                    <SegmentedOption
                      selected={employmentType === "full_time"}
                      onSelect={() => setEmploymentType("full_time")}
                    >
                      Full-time
                    </SegmentedOption>
                    <SegmentedOption
                      selected={employmentType === "part_time"}
                      onSelect={() => setEmploymentType("part_time")}
                    >
                      Part-time
                    </SegmentedOption>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>
                    Designation{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    placeholder="e.g. Graphic Designer, Senior Developer"
                    value={designation}
                    onChange={(event) => setDesignation(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Work Location</Label>
                  <div className="flex gap-2">
                    <SegmentedOption
                      selected={!isRemote}
                      onSelect={() => setIsRemote(false)}
                    >
                      On-site
                    </SegmentedOption>
                    <SegmentedOption
                      selected={isRemote}
                      onSelect={() => setIsRemote(true)}
                    >
                      Remote
                    </SegmentedOption>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>
                    Department{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <Select value={departmentId} onValueChange={setDepartmentId}>
                    <SelectTrigger className="w-full">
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
                  {selectedDept?.manager_name && (
                    <p className="text-xs text-muted-foreground">
                      Manager: {selectedDept.manager_name}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>
                    Supervisor{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <Select value={supervisorId} onValueChange={setSupervisorId}>
                    <SelectTrigger className="w-full">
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
                </div>
              </div>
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
                {isPending ? "Sending..." : "Send Invitation"}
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
          Invite Employee
        </Button>
      </DialogTrigger>
      {dialogContent}
    </Dialog>
  );
}
