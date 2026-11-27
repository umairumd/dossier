"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Eye, EyeOff, KeyRound, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { EmptyState } from "@/components/shared/empty-state";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addVaultEntry, deleteVaultEntry, revealVaultEntry, updateVaultEntry } from "@/lib/actions/clients/vault";
import type { VaultEntry } from "@/lib/clients/types";

type Draft = { label: string; username: string; secret: string; url: string; notes: string };
const EMPTY: Draft = { label: "", username: "", secret: "", url: "", notes: "" };

function EntryDialog({ clientId, entry, open, onOpenChange }: { clientId: string; entry: VaultEntry | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [show, setShow] = useState(false);
  const [pending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (next) {
      setShow(false);
      setDraft(entry ? { label: entry.label, username: entry.username ?? "", secret: "", url: entry.url ?? "", notes: entry.notes ?? "" } : EMPTY);
    }
  };

  const save = () =>
    startTransition(async () => {
      const result = entry ? await updateVaultEntry(clientId, entry.id, draft) : await addVaultEntry(clientId, draft);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(entry ? "Entry saved." : "Entry added.");
      onOpenChange(false);
      router.refresh();
    });

  const set = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{entry ? "Edit entry" : "New vault entry"}</DialogTitle>
          <DialogDescription>Encrypted at rest. Every reveal is written to the client&apos;s activity with your name.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <Field label="Label" htmlFor="vault-label" required>
            <Input id="vault-label" value={draft.label} onChange={set("label")} placeholder="Instagram, hosting panel, Meta Business…" autoFocus />
          </Field>
          <Field label="Username or email" htmlFor="vault-username">
            <Input id="vault-username" value={draft.username} onChange={set("username")} autoComplete="off" />
          </Field>
          <Field label={entry ? "New secret" : "Secret"} htmlFor="vault-secret" required={!entry} hint={entry ? "Leave empty to keep the current one." : undefined}>
            <div className="flex gap-2">
              <Input id="vault-secret" type={show ? "text" : "password"} value={draft.secret} onChange={set("secret")} autoComplete="new-password" />
              <Button type="button" variant="outline" size="icon" aria-label={show ? "Hide" : "Show"} onClick={() => setShow((s) => !s)}>
                {show ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          </Field>
          <Field label="Where" htmlFor="vault-url">
            <Input id="vault-url" value={draft.url} onChange={set("url")} placeholder="https://" />
          </Field>
          <Field label="Notes" htmlFor="vault-notes">
            <Textarea id="vault-notes" rows={2} value={draft.notes} onChange={set("notes")} placeholder="2FA on the office phone, recovery email…" />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button type="button" onClick={save} disabled={pending || !draft.label.trim() || (!entry && !draft.secret)}>{pending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewVaultEntryButton({ clientId, compact = false }: { clientId: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setOpen(true)}>
          <Plus data-icon="inline-start" />
          Add login
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus data-icon="inline-start" />
          New entry
        </Button>
      )}
      <EntryDialog clientId={clientId} entry={null} open={open} onOpenChange={setOpen} />
    </>
  );
}

export function VaultRow({ clientId, entry }: { clientId: string; entry: VaultEntry }) {
  const router = useRouter();
  const [secret, setSecret] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pending, startTransition] = useTransition();

  const reveal = () =>
    startTransition(async () => {
      const result = await revealVaultEntry(clientId, entry.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSecret(result.secret);
      // Hidden again after a minute, so a left-open page doesn't keep it on screen.
      setTimeout(() => setSecret(null), 60_000);
    });

  const copy = async () => {
    let value = secret;
    if (value === null) {
      const result = await revealVaultEntry(clientId, entry.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      value = result.secret;
    }
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied. Logged to the client's activity.");
    } catch {
      toast.error("Couldn't copy; reveal it instead.");
    }
  };

  const remove = () =>
    startTransition(async () => {
      const result = await deleteVaultEntry(clientId, entry.id);
      setDeleting(false);
      if (!result.ok) toast.error(result.error);
      else {
        toast.success("Entry deleted.");
        router.refresh();
      }
    });

  const host = entry.url ? entry.url.replace(/^https?:\/\//, "").replace(/\/.*$/, "") : null;

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill-active text-muted-foreground">
          <KeyRound className="size-4" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{entry.label}</span>
          <span className="truncate text-xs text-muted-foreground">
            {[entry.username, host].filter(Boolean).join(" · ") || "—"}
            {entry.notes ? ` · ${entry.notes}` : ""}
          </span>
        </span>
      </span>
      <span className="flex items-center gap-1 sm:shrink-0">
        {secret !== null ? (
          <code className="mr-2 max-w-[14rem] truncate rounded-md bg-fill-active px-2 py-1 font-mono text-[13px]" title={secret}>{secret}</code>
        ) : null}
        <Button variant="outline" size="sm" onClick={secret === null ? reveal : () => setSecret(null)} disabled={pending}>
          {secret === null ? <Eye data-icon="inline-start" /> : <EyeOff data-icon="inline-start" />}
          {secret === null ? "Reveal" : "Hide"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Copy secret" onClick={copy} disabled={pending}>
          <Copy />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${entry.label}`}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              <Pencil className="size-4" />
              Edit
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
              <Trash2 className="size-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
      <EntryDialog clientId={clientId} entry={entry} open={editing} onOpenChange={setEditing} />
      <AlertDialog open={deleting} onOpenChange={(o) => (o ? null : setDeleting(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &quot;{entry.label}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>The secret is gone for good. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={(e) => { e.preventDefault(); remove(); }}>
              {pending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

export function VaultList({ clientId, entries }: { clientId: string; entries: VaultEntry[] }) {
  if (entries.length === 0) {
    return <EmptyState icon={<KeyRound className="size-5" />} title="The vault is empty." description="Logins the team needs for this client: social accounts, hosting, ad managers. Encrypted; every reveal is logged." />;
  }
  return (
    <div className="surface-card rounded-xl bg-card px-4">
      <ul className="flex flex-col divide-y divide-line">
        {entries.map((entry) => (
          <VaultRow key={entry.id} clientId={clientId} entry={entry} />
        ))}
      </ul>
    </div>
  );
}
