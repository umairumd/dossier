"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Check, ChevronDown, Copy, FileDown, FilePen, Link2, Send, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { undoToast } from "@/components/shared/undo-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteDraftDocument, duplicateDocument, sendDocument, setDocumentStatus } from "@/lib/actions/clients/documents";
import type { ClientDocument, DocumentStatus } from "@/lib/clients/types";

export function DocumentActions({ document, clientEmail, publicUrl }: { document: ClientDocument; clientEmail: string | null; publicUrl: string }) {
  const router = useRouter();
  const [sendOpen, setSendOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [email, setEmail] = useState(clientEmail ?? "");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const kind = document.kind === "proposal" ? "proposal" : "agreement";

  const move = (to: DocumentStatus, label: string, back: DocumentStatus) =>
    startTransition(async () => {
      const result = await setDocumentStatus(document.id, to);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      undoToast(label, async () => {
        const undone = await setDocumentStatus(document.id, back);
        if (undone.ok) router.refresh();
        return undone;
      });
    });

  const send = () =>
    startTransition(async () => {
      const result = await sendDocument(document.id, { email, message });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Sent to ${email}.`);
      setSendOpen(false);
      router.refresh();
    });

  const duplicate = (asKind?: "agreement") =>
    startTransition(async () => {
      const result = await duplicateDocument(document.id, asKind);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(asKind ? "Agreement drafted from this proposal." : "Copied as a new draft.");
      router.push(`/documents/${result.id}`);
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteDraftDocument(document.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Draft deleted.");
      router.push("/documents");
    });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Link copied. Anyone with it can open the PDF.");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  };

  return (
    <>
      {document.status === "draft" || document.status === "sent" ? (
        <Button onClick={() => setSendOpen(true)} disabled={pending}>
          <Send data-icon="inline-start" />
          {document.status === "sent" ? "Send again" : "Send"}
        </Button>
      ) : null}
      {document.status === "sent" ? (
        <Button variant="outline" onClick={() => move("accepted", "Marked accepted.", "sent")} disabled={pending}>
          <Check data-icon="inline-start" />
          Accepted
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            More
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <a href={`/api/exports/document?id=${document.id}`}>
              <FileDown className="size-4" />
              Download PDF
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copyLink}>
            <Link2 className="size-4" />
            Copy public link
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {document.kind === "proposal" ? (
            <DropdownMenuItem onSelect={() => duplicate("agreement")}>
              <FilePen className="size-4" />
              Turn into an agreement
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => duplicate()}>
            <Copy className="size-4" />
            Duplicate as draft
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {document.status === "sent" ? (
            <>
              <DropdownMenuItem onSelect={() => move("declined", "Marked declined.", "sent")}>
                <X className="size-4" />
                Declined
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => move("draft", "Back to draft.", "sent")}>
                <Undo2 className="size-4" />
                Back to draft
              </DropdownMenuItem>
            </>
          ) : null}
          {document.status === "accepted" || document.status === "declined" ? (
            <DropdownMenuItem onSelect={() => move("sent", "Back to sent.", document.status)}>
              <Undo2 className="size-4" />
              Back to sent
            </DropdownMenuItem>
          ) : null}
          {document.status === "archived" ? (
            <DropdownMenuItem onSelect={() => move("draft", "Restored as a draft.", "archived")}>
              <Undo2 className="size-4" />
              Restore as draft
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => move("archived", "Archived.", document.status)}>
              <Archive className="size-4" />
              Archive
            </DropdownMenuItem>
          )}
          {document.status === "draft" ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
              <Trash2 className="size-4" />
              Delete draft
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send the {kind}</DialogTitle>
            <DialogDescription>An email with a link to the PDF. Save your edits first; the link always shows the latest saved version.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field label="To" htmlFor="doc-send-email" required>
              <Input id="doc-send-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Message" htmlFor="doc-send-message" hint="Optional. Replaces the standard line.">
              <Textarea id="doc-send-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSendOpen(false)} disabled={pending}>Cancel</Button>
            <Button onClick={send} disabled={pending || !email.trim()}>{pending ? "Sending…" : "Send"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={(o) => (o ? null : setDeleteOpen(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>All its versions go with it. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={(e) => { e.preventDefault(); remove(); }}>
              {pending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
