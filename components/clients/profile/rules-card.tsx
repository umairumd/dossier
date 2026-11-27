"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pin, PinOff, Plus } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { undoToast } from "@/components/shared/undo-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { addClientRule, removeClientRule, restoreClientRule, updateClientRule } from "@/lib/actions/clients/knowledge";
import { DISCIPLINE_LABEL, RULE_AUDIENCES, type RuleAudience } from "@/lib/clients/disciplines";
import type { ClientRule } from "@/lib/clients/model";
import { cn } from "@/lib/utils";

type Draft = { id: string | null; body: string; discipline: RuleAudience; pinned: boolean; openedAt: string };

/**
 * Rules and preferences: what anyone should know before working on the
 * client ("No stock photos of older people", "Salim checks every word").
 * Pinned rules head every briefing; each rule is for everyone or one
 * discipline.
 */
export function RulesCard({ clientId, rules, compact = false }: { clientId: string; rules: ClientRule[]; compact?: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<RuleAudience | "all">("all");
  const [pending, startTransition] = useTransition();

  const shown = rules.filter((r) => filter === "all" || r.discipline === filter);
  const used = new Set(rules.map((r) => r.discipline));

  const save = () =>
    startTransition(async () => {
      if (!draft) return;
      const input = { body: draft.body, discipline: draft.discipline, pinned: draft.pinned };
      const result = draft.id ? await updateClientRule(clientId, draft.id, input, draft.openedAt) : await addClientRule(clientId, input);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(draft.id ? "Rule saved." : "Rule added. The crew members it's for were notified.");
      setDraft(null);
      router.refresh();
    });

  const togglePin = (rule: ClientRule) =>
    startTransition(async () => {
      const result = await updateClientRule(clientId, rule.id, { body: rule.body, discipline: rule.discipline, pinned: !rule.pinned }, rule.updatedAt);
      if (!result.ok) toast.error(result.error);
      router.refresh();
    });

  const remove = (rule: ClientRule) =>
    startTransition(async () => {
      const result = await removeClientRule(clientId, rule.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      undoToast("Rule removed.", async () => {
        const back = await restoreClientRule(clientId, rule.id);
        if (back.ok) router.refresh();
        return back;
      });
    });

  return (
    <Card>
      <CardTitleHeader
        title="Rules and preferences"
        aside={
          <Button size="sm" variant="outline" onClick={() => setDraft({ id: null, body: "", discipline: "everyone", pinned: false, openedAt: "" })}>
            <Plus data-icon="inline-start" />
            Add rule
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-3">
        {!compact && rules.length > 3 ? (
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...RULE_AUDIENCES.filter((a) => used.has(a))] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn("h-7 rounded-full px-2.5 text-xs ring-1 ring-inset", filter === key ? "bg-fill-active text-foreground ring-line-strong" : "text-muted-foreground ring-edge hover:text-foreground")}
              >
                {key === "all" ? `All ${rules.length}` : DISCIPLINE_LABEL[key]}
              </button>
            ))}
          </div>
        ) : null}
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {rules.length === 0 ? "No rules yet. Add what everyone should know before working on this client: preferences, no-gos, who approves what." : "No rules for this discipline."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-edge">
            {shown.map((rule) => (
              <li key={rule.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                {rule.pinned ? <Pin className="mt-0.5 size-4 shrink-0 text-info" aria-label="Pinned" /> : <span className="mt-2 size-1.5 shrink-0 translate-x-1 rounded-full bg-line-strong" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words">{rule.body}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{DISCIPLINE_LABEL[rule.discipline]}</p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label="Rule actions" title="More" className="shrink-0 text-muted-foreground" disabled={pending}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setDraft({ id: rule.id, body: rule.body, discipline: rule.discipline, pinned: rule.pinned, openedAt: rule.updatedAt })}>Edit</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => togglePin(rule)}>
                      {rule.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                      {rule.pinned ? "Unpin" : "Pin to briefings"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => remove(rule)}>Remove</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? null : setDraft(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit rule" : "Add a rule"}</DialogTitle>
            <DialogDescription>One clear line someone new to the client needs to know.</DialogDescription>
          </DialogHeader>
          {draft ? (
            <DialogBody>
              <Field label="Rule" htmlFor="rule-body" required>
                <Textarea id="rule-body" value={draft.body} rows={3} maxLength={500} placeholder="e.g. Real team photos only, never stock images." onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
              </Field>
              <Field label="For" htmlFor="rule-for" hint={draft.id ? undefined : "People with this discipline on the crew are notified."}>
                <Select value={draft.discipline} onValueChange={(v) => setDraft({ ...draft, discipline: v as RuleAudience })}>
                  <SelectTrigger id="rule-for" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RULE_AUDIENCES.map((a) => <SelectItem key={a} value={a}>{DISCIPLINE_LABEL[a]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="flex flex-col">
                  Pin to briefings
                  <span className="text-xs text-muted-foreground">Shown first, and the crew is asked to read it again.</span>
                </span>
                <Switch checked={draft.pinned} onCheckedChange={(v) => setDraft({ ...draft, pinned: v === true })} aria-label="Pin to briefings" />
              </label>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={pending}>Cancel</Button>
            <Button onClick={save} disabled={pending || !draft?.body.trim()}>{pending ? "Saving…" : draft?.id ? "Save" : "Add rule"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
