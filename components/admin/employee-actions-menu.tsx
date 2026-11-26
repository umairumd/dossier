"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldOff,
  Archive,
  ArchiveRestore,
  Building2,
  FileStack,
  MoreHorizontal,
  Pencil,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { undoToast } from "@/components/shared/undo-toast";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { resetTwoStep } from "@/lib/actions/mfa";
import {
  archiveEmployee,
  permanentlyDeleteEmployee,
  restoreEmployee,
  setEmployeeActive,
} from "@/lib/actions/admin/employees";
import type { DepartmentOption } from "@/types/department";
import type { EmployeeListItem } from "@/types/employee";
import type { ReportTemplate } from "@/types/template";
import { AssignDepartmentsDialog } from "./assign-departments-dialog";
import { AssignSupervisorsDialog } from "./assign-supervisors-dialog";
import { AssignTemplateDialog } from "./assign-template-dialog";
import { EditEmployeeDialog } from "./edit-employee-dialog";

// Activate, deactivate, archive and restore are reversible, so they happen
// at once with Undo; the permanent delete and the 2FA reset still ask.
type DialogAction = "delete" | "resetTwoStep";

interface DialogConfig {
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant: "default" | "destructive";
  action: () => Promise<{ success: boolean; error?: string }>;
  successMessage: string;
}

interface EmployeeActionsMenuProps {
  employee: EmployeeListItem;
  isSelf: boolean;
  departments: DepartmentOption[];
  candidates: EmployeeListItem[];
  redirectOnDelete?: string;
  templates: ReportTemplate[];
  currentTemplateSource: "individual" | "department" | "default" | "none";
  currentTemplateSourceName: string | null;
  hideAssignments?: boolean;
  separateEditButton?: boolean;
}

export function EmployeeActionsMenu({
  employee,
  isSelf,
  departments,
  candidates,
  redirectOnDelete,
  templates,
  currentTemplateSource,
  currentTemplateSourceName,
  hideAssignments = false,
  separateEditButton = false,
}: EmployeeActionsMenuProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialogAction, setDialogAction] = useState<DialogAction | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [assignDeptOpen, setAssignDeptOpen] = useState(false);
  const [assignSupervisorsOpen, setAssignSupervisorsOpen] = useState(false);
  const [assignTemplateOpen, setAssignTemplateOpen] = useState(false);

  const isArchived = employee.status === "archived";
  const isOtherOwner = employee.role === "owner" && !isSelf;
  const showAssignments =
    !hideAssignments &&
    !isArchived &&
    ["manager", "member", "admin"].includes(employee.role);

  const dialogConfigs: Record<DialogAction, DialogConfig> = {
    delete: {
      title: "Permanently delete this employee?",
      description: `This removes ${employee.full_name}'s account and every report they've ever submitted. This cannot be undone, and their email address will become available to invite again.`,
      confirmLabel: "Delete permanently",
      confirmVariant: "destructive",
      action: () => permanentlyDeleteEmployee(employee.id),
      successMessage: "Employee permanently deleted.",
    },
    resetTwoStep: {
      title: "Reset 2FA?",
      description: `Use this when ${employee.full_name} has lost their phone. Their password alone will sign them in until they turn two-step sign-in on again.`,
      confirmLabel: "Reset",
      confirmVariant: "destructive",
      action: () => resetTwoStep(employee.id),
      successMessage: "Two-step sign-in reset.",
    },
  };

  // Done at once, with the opposite action on the toast's Undo button.
  const runUndoable = (
    action: () => Promise<{ success: boolean; error?: string }>,
    message: string,
    undo: () => Promise<{ success: boolean; error?: string }>,
  ) => {
    startTransition(async () => {
      const result = await action();
      if (!result.success) {
        toast.error(result.error ?? "Action failed.");
        return;
      }
      undoToast(message, async () => {
        const back = await undo();
        if (back.success) router.refresh();
        return back;
      });
    });
  };

  const handleConfirm = () => {
    if (!dialogAction) return;

    const config = dialogConfigs[dialogAction];

    startTransition(async () => {
      const result = await config.action();

      if (!result.success) {
        toast.error(result.error ?? "Action failed.");
        setDialogAction(null);
        return;
      }

      toast.success(config.successMessage);
      setDialogAction(null);

      if (dialogAction === "delete" && redirectOnDelete) {
        router.push(redirectOnDelete);
      }
    });
  };

  const currentConfig = dialogAction ? dialogConfigs[dialogAction] : null;

  if (isOtherOwner) {
    return <EmployeeActionsMenuDisabled />;
  }

  return (
    <>
      <div className="flex items-center gap-2">
        {separateEditButton && (
          <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" />
            Edit
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="More">
              <MoreHorizontal className="size-4" />
              <span className="sr-only">Actions</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {!separateEditButton && (
              <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                <Pencil className="size-4" />
                Edit
              </DropdownMenuItem>
            )}

            {showAssignments && !separateEditButton && (
              <DropdownMenuSeparator />
            )}

            {showAssignments && (
              <>
                <DropdownMenuItem onSelect={() => setAssignDeptOpen(true)}>
                  <Building2 className="size-4" />
                  Edit departments
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setAssignSupervisorsOpen(true)}>
                  <UserCheck className="size-4" />
                  Edit supervisor
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setAssignTemplateOpen(true)}>
                  <FileStack className="size-4" />
                  Edit report template
                </DropdownMenuItem>
              </>
            )}

            {(showAssignments || !separateEditButton) && (
              <DropdownMenuSeparator />
            )}

            {!isArchived && (
              <>
                {employee.is_active ? (
                  !isOtherOwner && (
                    <DropdownMenuItem
                      onSelect={() =>
                        runUndoable(
                          () => setEmployeeActive(employee.id, false),
                          "Employee deactivated.",
                          () => setEmployeeActive(employee.id, true),
                        )
                      }
                      disabled={isSelf}
                    >
                      <UserX className="size-4" />
                      Deactivate
                    </DropdownMenuItem>
                  )
                ) : (
                  <DropdownMenuItem
                    onSelect={() =>
                      runUndoable(
                        () => setEmployeeActive(employee.id, true),
                        "Employee activated.",
                        () => setEmployeeActive(employee.id, false),
                      )
                    }
                  >
                    <UserCheck className="size-4" />
                    Activate
                  </DropdownMenuItem>
                )}

                {!isSelf && (
                  <DropdownMenuItem onSelect={() => setDialogAction("resetTwoStep")}>
                    <ShieldOff className="size-4" />
                    Reset 2FA
                  </DropdownMenuItem>
                )}

                {!isOtherOwner && (
                  <DropdownMenuItem
                    onSelect={() =>
                      runUndoable(
                        () => archiveEmployee(employee.id),
                        "Employee archived.",
                        () => restoreEmployee(employee.id),
                      )
                    }
                    disabled={isSelf}
                  >
                    <Archive className="size-4" />
                    Archive
                  </DropdownMenuItem>
                )}
              </>
            )}

            {isArchived && (
              <>
                <DropdownMenuItem
                  onSelect={() =>
                    runUndoable(
                      () => restoreEmployee(employee.id),
                      "Employee restored.",
                      () => archiveEmployee(employee.id),
                    )
                  }
                >
                  <ArchiveRestore className="size-4" />
                  Restore
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  onSelect={() => setDialogAction("delete")}
                  className="text-destructive focus:text-destructive"
                  disabled={isSelf}
                >
                  <Trash2 className="size-4" />
                  Delete permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <EditEmployeeDialog
        employee={employee}
        isSelf={isSelf}
        open={editOpen}
        onOpenChange={setEditOpen}
      />

      <AssignDepartmentsDialog
        employee={employee}
        departments={departments}
        open={assignDeptOpen}
        onOpenChange={setAssignDeptOpen}
      />

      <AssignSupervisorsDialog
        employee={employee}
        candidates={candidates}
        open={assignSupervisorsOpen}
        onOpenChange={setAssignSupervisorsOpen}
      />

      <AssignTemplateDialog
        profileId={employee.id}
        personName={employee.full_name}
        currentTemplateId={employee.template_id}
        templates={templates}
        currentTemplateSource={currentTemplateSource}
        currentTemplateSourceName={currentTemplateSourceName}
        open={assignTemplateOpen}
        onOpenChange={setAssignTemplateOpen}
      />

      <AlertDialog
        open={dialogAction !== null}
        onOpenChange={(open) => !open && setDialogAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{currentConfig?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {currentConfig?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={currentConfig?.confirmVariant}
              onClick={handleConfirm}
              disabled={isPending}
            >
              {isPending ? "Working…" : currentConfig?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function EmployeeActionsMenuDisabled() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" disabled aria-label="No actions available">
          <MoreHorizontal className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>No actions available</TooltipContent>
    </Tooltip>
  );
}
