"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Heading2, List, Plus, Receipt, Sparkles, Text, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { draftDocumentWithAi, saveDocument } from "@/lib/actions/clients/documents";
import { CURRENCIES, formatMoney } from "@/lib/clients/money";
import type { ClientDocument, DocumentBlock } from "@/lib/clients/types";
import { cn } from "@/lib/utils";

const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function blank(type: DocumentBlock["type"], currency: string): DocumentBlock {
  switch (type) {
    case "heading": return { id: newId(), type, text: "" };
    case "paragraph": return { id: newId(), type, text: "" };
    case "list": return { id: newId(), type, items: [""] };
    case "pricing": return { id: newId(), type, rows: [{ label: "", amount: 0 }], currency };
  }
}

const TYPES: { type: DocumentBlock["type"]; label: string; Icon: typeof Text }[] = [
  { type: "heading", label: "Heading", Icon: Heading2 },
  { type: "paragraph", label: "Paragraph", Icon: Text },
  { type: "list", label: "List", Icon: List },
  { type: "pricing", label: "Pricing", Icon: Receipt },
];

/** The body of a draft, block by block. Save keeps the previous version. */
export function DocumentEditor({ document, currency, aiAvailable }: { document: ClientDocument; currency: string; aiAvailable: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(document.title);
  const [blocks, setBlocks] = useState<DocumentBlock[]>(document.blocks);
  const [dirty, setDirty] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [brief, setBrief] = useState("");
  const [pending, startTransition] = useTransition();
  const [drafting, startDrafting] = useTransition();

  const update = (next: DocumentBlock[]) => {
    setBlocks(next);
    setDirty(true);
  };
  const patch = (id: string, changes: Partial<DocumentBlock>) => update(blocks.map((b) => (b.id === id ? ({ ...b, ...changes } as DocumentBlock) : b)));
  const move = (index: number, delta: number) => {
    const next = [...blocks];
    const [b] = next.splice(index, 1);
    next.splice(index + delta, 0, b);
    update(next);
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveDocument(document.id, { title, blocks });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Saved as version ${result.version}.`);
      setDirty(false);
      router.refresh();
    });

  const draft = () =>
    startDrafting(async () => {
      const result = await draftDocumentWithAi(document.id, brief);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      update(result.blocks);
      setAiOpen(false);
      toast.success("Drafted. Read it through, edit, then save.");
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardContent className="pt-5">
            <Input
              value={title}
              onChange={(e) => { setTitle(e.target.value); setDirty(true); }}
              aria-label="Title"
              className="h-auto border-0 bg-transparent px-0 text-2xl font-semibold tracking-tight shadow-none focus-visible:ring-0"
            />
          </CardContent>
        </Card>
        {blocks.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-3 py-8 text-sm text-muted-foreground">
              <p>Empty so far. Add blocks below{aiAvailable ? ", or draft the whole thing from the client's intake" : ""}.</p>
              {aiAvailable ? (
                <Button variant="outline" onClick={() => setAiOpen(true)}>
                  <Sparkles data-icon="inline-start" />
                  Draft with AI
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
        {blocks.map((block, index) => (
          <Card key={block.id} className="group/block">
            <CardTitleHeader
              title={<span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{TYPES.find((t) => t.type === block.type)?.label}</span>}
              aside={
                <span className="flex items-center gap-0.5">
                  <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={index === blocks.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Remove block" onClick={() => update(blocks.filter((b) => b.id !== block.id))}><Trash2 /></Button>
                </span>
              }
            />
            <CardContent>
              {block.type === "heading" ? (
                <Input value={block.text} placeholder="Heading" aria-label="Heading" className="text-lg font-semibold" onChange={(e) => patch(block.id, { text: e.target.value })} />
              ) : block.type === "paragraph" ? (
                <Textarea value={block.text} rows={Math.min(12, Math.max(3, block.text.split("\n").length + 1))} placeholder="Write…" aria-label="Paragraph" onChange={(e) => patch(block.id, { text: e.target.value })} />
              ) : block.type === "list" ? (
                <Textarea value={block.items.join("\n")} rows={Math.min(12, block.items.length + 2)} placeholder="One point per line" aria-label="List items" onChange={(e) => patch(block.id, { items: e.target.value.split("\n") })} />
              ) : (
                <PricingEditor block={block} onChange={(changes) => patch(block.id, changes)} />
              )}
            </CardContent>
          </Card>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Add</span>
          {TYPES.map(({ type, label, Icon }) => (
            <Button key={type} variant="outline" size="sm" onClick={() => update([...blocks, blank(type, currency)])}>
              <Icon data-icon="inline-start" />
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
        <Button onClick={save} disabled={pending || !dirty || !title.trim()}>{pending ? "Saving…" : dirty ? "Save" : "Saved"}</Button>
        {aiAvailable ? (
          <Button variant="outline" onClick={() => setAiOpen(true)} disabled={drafting}>
            <Sparkles data-icon="inline-start" />
            {blocks.length ? "Redraft with AI" : "Draft with AI"}
          </Button>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Version {document.version}. Each save keeps the previous one. The AI draft is one call from the intake and your brief; nothing is saved until you save.
        </p>
      </div>

      <Dialog open={aiOpen} onOpenChange={setAiOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Draft with AI</DialogTitle>
            <DialogDescription>
              The client&apos;s intake plus your brief go to the model once. {blocks.length ? "The draft replaces what's here (unsaved)." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field label="Brief" htmlFor="ai-brief" hint="Scope, prices, timeline, anything the intake doesn't say.">
              <Textarea id="ai-brief" rows={6} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Monthly social media for Instagram and TikTok, 12 posts and 8 reels a month, PKR 150,000/month, 6-month term, starts January…" autoFocus />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAiOpen(false)} disabled={drafting}>Cancel</Button>
            <Button onClick={draft} disabled={drafting}>{drafting ? "Drafting…" : "Draft"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PricingEditor({ block, onChange }: { block: Extract<DocumentBlock, { type: "pricing" }>; onChange: (changes: Partial<Extract<DocumentBlock, { type: "pricing" }>>) => void }) {
  const total = block.rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const setRow = (i: number, row: Partial<{ label: string; amount: number }>) => onChange({ rows: block.rows.map((r, j) => (j === i ? { ...r, ...row } : r)) });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Currency</span>
        <Select value={block.currency} onValueChange={(v) => onChange({ currency: v })}>
          <SelectTrigger className="w-24" aria-label="Currency"><SelectValue /></SelectTrigger>
          <SelectContent>
            {CURRENCIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {block.rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_8rem_2rem] gap-2">
          <Input value={row.label} placeholder="Item" aria-label="Item" onChange={(e) => setRow(i, { label: e.target.value })} />
          <Input value={row.amount === 0 ? "" : String(row.amount)} inputMode="decimal" placeholder="0" aria-label="Amount" onChange={(e) => setRow(i, { amount: Number(e.target.value) || 0 })} />
          <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label="Remove row" disabled={block.rows.length === 1} onClick={() => onChange({ rows: block.rows.filter((_, j) => j !== i) })}><Trash2 /></Button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={() => onChange({ rows: [...block.rows, { label: "", amount: 0 }] })}>
          <Plus data-icon="inline-start" />
          Row
        </Button>
        <span className={cn("text-sm font-medium tabular-nums")}>Total {formatMoney(total, block.currency)}</span>
      </div>
      <Input value={block.note ?? ""} placeholder="Note under the table (payment terms, what's excluded)" aria-label="Pricing note" onChange={(e) => onChange({ note: e.target.value })} />
    </div>
  );
}
