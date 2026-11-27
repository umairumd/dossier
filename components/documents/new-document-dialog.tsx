"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createDocument } from "@/lib/actions/clients/documents";
import type { DocumentKind } from "@/lib/clients/types";

export function NewDocumentDialog({ clients, clientId: fixedClientId }: { clients: { id: string; name: string }[]; clientId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(fixedClientId ?? clients[0]?.id ?? "");
  const [kind, setKind] = useState<DocumentKind>("proposal");
  const [title, setTitle] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const result = await createDocument({ clientId, kind, title });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      router.push(`/documents/${result.id}`);
    });

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setTitle(""); setKind("proposal"); setClientId(fixedClientId ?? clients[0]?.id ?? ""); } }}>
      <DialogTrigger asChild>
        <Button>
          <Plus data-icon="inline-start" />
          New proposal
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New proposal or agreement</DialogTitle>
          <DialogDescription>A proposal or an agreement. You can write it, or draft it from the client&apos;s intake and edit from there.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {fixedClientId ? null : (
            <Field label="Client" htmlFor="doc-client" required>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger id="doc-client"><SelectValue placeholder="Pick a client" /></SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Kind" htmlFor="doc-kind">
            <Select value={kind} onValueChange={(v) => setKind(v as DocumentKind)}>
              <SelectTrigger id="doc-kind"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="proposal">Proposal</SelectItem>
                <SelectItem value="agreement">Agreement</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Title" htmlFor="doc-title" required>
            <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Social media management, 2027" autoFocus />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending || !title.trim() || !clientId}>{pending ? "Creating…" : "Create"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
