"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, MoreHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { undoToast } from "@/components/shared/undo-toast";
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
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { archiveApplications, deleteApplications } from "@/lib/actions/admin/hiring";

/** Archive or delete one applicant, from their page. */
export function ApplicantMenu({ applicationId, openingId, archived }: { applicationId: string; openingId: string; archived: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();

  function archive(next: boolean) {
    startTransition(async () => {
      const result = await archiveApplications([applicationId], next);
      if (!result.ok) return void toast.error(result.error);
      undoToast(next ? "Archived. Find them under Archived in the list." : "Brought back from the archive.", async () => {
        const back = await archiveApplications([applicationId], !next);
        if (back.ok) router.refresh();
        return back;
      });
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteApplications([applicationId]);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Deleted.");
      router.push(`/hiring/${openingId}`);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8" aria-label="More" disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => archive(!archived)}>
            {archived ? <ArchiveRestore /> : <Archive />}
            {archived ? "Bring back" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this applicant?</AlertDialogTitle>
            <AlertDialogDescription>Their answers, files, notes and history are deleted for good. To keep a record, archive instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove} disabled={pending}>
              Delete for good
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
