"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, ChevronDown, FileDown, Link2, Send, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { undoToast } from "@/components/shared/undo-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteDraftInvoice, sendInvoice, setInvoiceStatus } from "@/lib/actions/clients/invoices";
import type { Invoice } from "@/lib/clients/types";

/** Send, mark paid, void, PDF: the controls in the header of one invoice. */
export function InvoiceActions({
  invoice, clientEmail, publicUrl, saveButton, beforeSend,
}: {
  invoice: Invoice; clientEmail: string | null; publicUrl: string;
  /** A draft's Save, placed between More and Send. */
  saveButton?: React.ReactNode;
  /** Saves unsaved edits first; false stops the send. */
  beforeSend?: () => Promise<boolean>;
}) {
  const router = useRouter();
  const [sendOpen, setSendOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [email, setEmail] = useState(clientEmail ?? "");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const openSend = async () => {
    if (beforeSend && !(await beforeSend())) return;
    setSendOpen(true);
  };

  const move = (to: Invoice["status"], label: string, back: Invoice["status"]) =>
    startTransition(async () => {
      if (to === "sent" && beforeSend && !(await beforeSend())) return;
      const result = await setInvoiceStatus(invoice.id, to);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      undoToast(label, async () => {
        const undone = await setInvoiceStatus(invoice.id, back);
        if (undone.ok) router.refresh();
        return undone;
      });
    });

  const send = () =>
    startTransition(async () => {
      const result = await sendInvoice(invoice.id, { email, message });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Sent to ${email}.`);
      setSendOpen(false);
      router.refresh();
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteDraftInvoice(invoice.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Draft deleted.");
      router.push("/invoices/drafts");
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" aria-label="More">
            More
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <a href={`/api/exports/invoice?id=${invoice.id}`}>
              <FileDown className="size-4" />
              Download PDF
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copyLink}>
            <Link2 className="size-4" />
            Copy public link
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {invoice.status === "draft" ? (
            <DropdownMenuItem onSelect={() => move("sent", "Marked sent (no email).", "draft")}>
              <Check className="size-4" />
              Mark sent without emailing
            </DropdownMenuItem>
          ) : null}
          {invoice.status === "sent" ? (
            <DropdownMenuItem onSelect={() => move("draft", "Back to draft.", "sent")}>
              <Undo2 className="size-4" />
              Back to draft
            </DropdownMenuItem>
          ) : null}
          {invoice.status === "paid" ? (
            <DropdownMenuItem onSelect={() => move("sent", "Marked unpaid.", "paid")}>
              <Undo2 className="size-4" />
              Mark unpaid
            </DropdownMenuItem>
          ) : null}
          {invoice.status === "void" ? (
            <DropdownMenuItem onSelect={() => move("draft", "Restored as a draft.", "void")}>
              <Undo2 className="size-4" />
              Restore as draft
            </DropdownMenuItem>
          ) : null}
          {invoice.status === "draft" || invoice.status === "sent" ? (
            <DropdownMenuItem onSelect={() => move("void", "Invoice voided.", invoice.status)}>
              <Ban className="size-4" />
              Void
            </DropdownMenuItem>
          ) : null}
          {invoice.status === "draft" ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
              <Trash2 className="size-4" />
              Delete draft
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {saveButton}
      {invoice.status === "draft" || invoice.status === "sent" ? (
        <Button variant={invoice.status === "sent" ? "outline" : "default"} onClick={() => void openSend()} disabled={pending}>
          <Send data-icon="inline-start" />
          {invoice.status === "sent" ? "Send again" : "Send"}
        </Button>
      ) : null}
      {invoice.status === "sent" ? (
        <Button onClick={() => move("paid", "Marked paid.", "sent")} disabled={pending}>
          <Check data-icon="inline-start" />
          Mark paid
        </Button>
      ) : null}

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send {invoice.number}</DialogTitle>
            <DialogDescription>An email with a link to the PDF. The invoice is marked sent.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field label="To" htmlFor="send-email" required>
              <Input id="send-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="billing@client.com" />
            </Field>
            <Field label="Message" htmlFor="send-message" hint="Optional. Replaces the standard line.">
              <Textarea id="send-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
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
            <AlertDialogTitle>Delete draft {invoice.number}?</AlertDialogTitle>
            <AlertDialogDescription>The number may be reused by the next draft. This can&apos;t be undone.</AlertDialogDescription>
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
