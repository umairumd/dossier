"use client";

import { useState, useTransition } from "react";
import { Ban, Copy, Link2, Mail, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EditEmployeeDialog } from "./edit-employee-dialog";
import {
  archiveEmployee,
  permanentlyDeleteEmployee,
  resendInvitation,
  cancelInvitationLinks,
} from "@/lib/actions/admin/employees";
import type { EmployeeListItem } from "@/types/employee";

interface InvitationActionsMenuProps {
  employee: EmployeeListItem;
  isSelf: boolean;
}

export function InvitationActionsMenu({
  employee,
  isSelf,
}: InvitationActionsMenuProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  // A freshly made link, shown so it can be copied with a click.
  const [link, setLink] = useState<string | null>(null);

  const handleResend = (sendEmail: boolean) => {
    startTransition(async () => {
      const result = await resendInvitation(employee.id, { sendEmail });
      if (!result.success) {
        toast.error(result.error ?? "Couldn't create a new invitation.");
        return;
      }
      if (sendEmail && result.emailSent) {
        toast.success(`Invitation emailed to ${employee.email ?? employee.full_name}.`);
        return;
      }
      if (sendEmail) toast.warning("The email wasn't sent. Share the link instead.");
      setLink(result.inviteLink ?? null);
    });
  };

  // For an invitation sent to the wrong place: every link they hold stops
  // working. They stay invited; send a new one when ready.
  const handleCancelLinks = () => {
    startTransition(async () => {
      const result = await cancelInvitationLinks(employee.id);
      if (!result.success) {
        toast.error(result.error ?? "Couldn't cancel the links.");
        return;
      }
      toast.success("Their invitation links no longer work.");
    });
  };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Failed to copy to clipboard.");
    }
  };

  const handleDelete = () => {
    startTransition(async () => {
      const archived = await archiveEmployee(employee.id);
      if (!archived.success) {
        toast.error(archived.error ?? "Couldn't delete invitation.");
        setDeleteOpen(false);
        return;
      }

      const deleted = await permanentlyDeleteEmployee(employee.id);
      if (!deleted.success) {
        toast.error(deleted.error ?? "Couldn't delete invitation.");
        setDeleteOpen(false);
        return;
      }

      toast.success("Invitation deleted.");
      setDeleteOpen(false);
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8" aria-label="More">
            <MoreHorizontal className="size-4" />
            <span className="sr-only">Actions</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handleResend(true)} disabled={isPending}>
            <Mail className="size-4" />
            Email invitation again
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handleResend(false)} disabled={isPending}>
            <Link2 className="size-4" />
            Get a new link
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={handleCancelLinks} disabled={isPending}>
            <Ban className="size-4" />
            Cancel their links
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => setDeleteOpen(true)}
            className="text-destructive focus:text-destructive"
            disabled={isSelf}
          >
            <Trash2 className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <EditEmployeeDialog
        employee={employee}
        isSelf={isSelf}
        open={editOpen}
        onOpenChange={setEditOpen}
      />

      <Dialog open={link !== null} onOpenChange={(open) => !open && setLink(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Invitation link</DialogTitle>
            <DialogDescription>
              Share it with {employee.full_name}. It works once and expires in
              24 hours; any earlier link has stopped working.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <p className="break-all rounded-lg bg-fill-subtle p-4 font-mono text-xs">{link}</p>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLink(null)}>
              Done
            </Button>
            <Button type="button" onClick={copyLink}>
              <Copy className="size-4" />
              Copy link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete invitation?</AlertDialogTitle>
            <AlertDialogDescription>
              {employee.full_name} will be permanently removed. This only works
              if they have not submitted any reports.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isPending}
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
