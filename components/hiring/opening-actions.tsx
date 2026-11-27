"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Eye, FileUp, MoreHorizontal, Pencil, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteOpening, setOpeningStatus, undoImport } from "@/lib/actions/admin/hiring";
import { careersLink } from "@/lib/hiring/links";
import type { OpeningStatus } from "@/lib/hiring/schema";

export function OpeningActions({
  openingId,
  slug,
  status,
  published,
  version,
  total,
  lastImport,
  careersUrl,
}: {
  openingId: string;
  slug: string;
  status: OpeningStatus;
  published: boolean;
  /** The live form's version, null before it's published. */
  version: number | null;
  total: number;
  lastImport: { versionId: string; sourceName: string | null; applicants: number } | null;
  /** This organization's careers site, or null when it has none. */
  careersUrl: string | null;
}) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [pending, startTransition] = useTransition();
  const link = careersLink(careersUrl, slug);

  function changeStatus(next: string) {
    if (next === status) return;
    startTransition(async () => {
      const result = await setOpeningStatus(openingId, next);
      if (!result.ok) return void toast.error(result.error);
      toast.success(next === "open" ? "The opening is taking applications." : next === "paused" ? "Paused. The form says it isn't taking applications for now." : "Closed.");
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteOpening(openingId);
      setConfirmDelete(false);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Opening deleted.");
      router.push("/hiring");
    });
  }

  function undo() {
    if (!lastImport) return;
    startTransition(async () => {
      const result = await undoImport(openingId, lastImport.versionId);
      setConfirmUndo(false);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Removed ${result.removed} imported applicants.`);
      router.refresh();
    });
  }

  async function copy() {
    if (!link) return void toast.error("Set NEXT_PUBLIC_CAREERS_URL to get public links.");
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied.");
    } catch {
      toast.error(link);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="More" disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {/* The form: edit, see and share it; then bringing applicants in from a sheet. */}
          <DropdownMenuItem asChild>
            <Link href={`/hiring/${openingId}/form`}>
              <Pencil />
              Edit the form
              <DropdownMenuShortcut>{version ? `live · v${version}` : "not live"}</DropdownMenuShortcut>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`/hiring/careers/${slug}`}>
              <Eye />
              Preview the form
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copy} disabled={!published}>
            <Copy />
            Copy public link
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href={`/hiring/${openingId}/import`}>
              <FileUp />
              Import a sheet
            </Link>
          </DropdownMenuItem>
          {lastImport && lastImport.applicants > 0 && (
            <DropdownMenuItem onSelect={() => setConfirmUndo(true)}>
              <Undo2 />
              Undo last import ({lastImport.applicants})
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Taking applications</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={status} onValueChange={changeStatus}>
            <DropdownMenuRadioItem value="open" disabled={!published}>
              Open
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="paused" disabled={!published}>
              Paused
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="closed">Closed</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          {total === 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                <Trash2 />
                Delete role
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmUndo} onOpenChange={setConfirmUndo}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo the last import?</AlertDialogTitle>
            <AlertDialogDescription>
              Deletes the {lastImport?.applicants ?? 0} applicants added from {lastImport?.sourceName ?? "the last sheet"}, with their notes and stages. Anyone added another way stays.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={undo} disabled={pending}>
              Undo import
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this role?</AlertDialogTitle>
            <AlertDialogDescription>It has no applicants, so nothing else is lost. Its form and versions are deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove} disabled={pending}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
