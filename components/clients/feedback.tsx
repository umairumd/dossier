"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/form-field";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { addFeedback, deleteFeedback, saveFeedbackQuestions } from "@/lib/actions/clients/feedback";
import type { FeedbackEntry, FeedbackQuestion } from "@/lib/clients/types";
import { formatDate } from "@/lib/helpers/dates";
import { cn } from "@/lib/utils";

const SCORES = [1, 2, 3, 4, 5];

function ScorePicker({ value, onChange, name }: { value: number | null; onChange: (n: number) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex gap-1">
      {SCORES.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          onClick={() => onChange(n)}
          className={cn(
            "size-9 rounded-lg text-sm tabular-nums ring-1 ring-inset ring-edge transition-colors hover:bg-fill-hover",
            value === n && "bg-primary text-primary-foreground ring-primary hover:bg-primary",
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function AddFeedbackDialog({ clientId, questions }: { clientId: string; questions: FeedbackQuestion[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scores, setScores] = useState<Record<string, number | string>>({});
  const [notes, setNotes] = useState("");
  const [pending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setEntryDate(new Date().toISOString().slice(0, 10));
      setScores({});
      setNotes("");
    }
  };

  const submit = () => {
    if (!questions.some((q) => q.kind === "score" && typeof scores[q.id] === "number")) {
      toast.error("Score at least one question.");
      return;
    }
    startTransition(async () => {
      const result = await addFeedback(clientId, { entryDate, scores, notes });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Feedback added. Health updated.");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus data-icon="inline-start" />
          Add feedback
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add feedback</DialogTitle>
          <DialogDescription>How the relationship is going right now. 1 is poor, 5 is great.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[70vh] overflow-y-auto">
          <Field label="Date" htmlFor="feedback-date">
            <Input id="feedback-date" type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="sm:w-48" />
          </Field>
          {questions.map((q) =>
            q.kind === "score" ? (
              <Field key={q.id} label={q.label}>
                <ScorePicker name={q.label} value={typeof scores[q.id] === "number" ? (scores[q.id] as number) : null} onChange={(n) => setScores((s) => ({ ...s, [q.id]: n }))} />
              </Field>
            ) : (
              <Field key={q.id} label={q.label} htmlFor={`feedback-${q.id}`}>
                <Textarea id={`feedback-${q.id}`} rows={2} value={typeof scores[q.id] === "string" ? (scores[q.id] as string) : ""} onChange={(e) => setScores((s) => ({ ...s, [q.id]: e.target.value }))} />
              </Field>
            ),
          )}
          <Field label="Notes" htmlFor="feedback-notes">
            <Textarea id="feedback-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything else from the check-in." />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Owners and admins set the questions for every client. */
export function FeedbackQuestionsDialog({ questions }: { questions: FeedbackQuestion[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FeedbackQuestion[]>(questions);
  const [pending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) setDraft(questions);
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveFeedbackQuestions(draft);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Questions saved.");
      setOpen(false);
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings2 data-icon="inline-start" />
          Questions
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Feedback questions</DialogTitle>
          <DialogDescription>The same questions for every client. Scores feed the health; text questions are notes.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[70vh] overflow-y-auto">
          {draft.map((q, index) => (
            <div key={index} className="flex items-start gap-2">
              <Input
                value={q.label}
                placeholder="Question"
                aria-label={`Question ${index + 1}`}
                onChange={(e) => setDraft((d) => d.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)))}
              />
              <Select value={q.kind} onValueChange={(v) => setDraft((d) => d.map((x, i) => (i === index ? { ...x, kind: v as FeedbackQuestion["kind"] } : x)))}>
                <SelectTrigger className="w-28 shrink-0" aria-label="Kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="score">Score</SelectItem>
                  <SelectItem value="text">Text</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label="Remove question" onClick={() => setDraft((d) => d.filter((_, i) => i !== index))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={draft.length >= 20}
            onClick={() => setDraft((d) => [...d, { id: `q${Date.now().toString(36)}`, label: "", kind: "score" }])}
          >
            <Plus data-icon="inline-start" />
            Add question
          </Button>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button type="button" onClick={save} disabled={pending || draft.some((q) => !q.label.trim())}>{pending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FeedbackList({ clientId, entries, questions, meId, leader }: { clientId: string; entries: FeedbackEntry[]; questions: FeedbackQuestion[]; meId: string; leader: boolean }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  if (entries.length === 0) {
    return <EmptyState icon={<MessageSquare className="size-5" />} title="No feedback yet." description="Add one after each check-in or review. The last five entries set the client's health." />;
  }
  const remove = (entry: FeedbackEntry) =>
    startTransition(async () => {
      const result = await deleteFeedback(clientId, entry.id);
      if (!result.ok) toast.error(result.error);
      else {
        toast.success("Entry removed.");
        router.refresh();
      }
    });
  return (
    <div className="flex flex-col gap-4">
      {entries.map((entry) => {
        const scoreQs = questions.filter((q) => q.kind === "score" && typeof entry.scores[q.id] === "number");
        const textQs = questions.filter((q) => q.kind === "text" && typeof entry.scores[q.id] === "string" && (entry.scores[q.id] as string).trim());
        return (
          <Card key={entry.id}>
            <CardTitleHeader
              title={formatDate(entry.entryDate)}
              aside={
                <span className="flex items-center gap-2">
                  <span>{entry.authorName ?? "Former employee"}</span>
                  {leader || entry.authorId === meId ? (
                    <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Remove entry" onClick={() => remove(entry)}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </span>
              }
            />
            <CardContent className="flex flex-col gap-3 text-sm">
              {scoreQs.length > 0 ? (
                <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {scoreQs.map((q) => (
                    <li key={q.id} className="flex items-center justify-between gap-3">
                      <span className="truncate text-muted-foreground">{q.label}</span>
                      <span className="flex gap-0.5" aria-label={`${entry.scores[q.id]} of 5`}>
                        {SCORES.map((n) => (
                          <span key={n} className={cn("size-2 rounded-full", n <= (entry.scores[q.id] as number) ? "bg-primary" : "bg-fill-active")} />
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {textQs.map((q) => (
                <div key={q.id}>
                  <p className="text-xs text-muted-foreground">{q.label}</p>
                  <p className="whitespace-pre-wrap">{entry.scores[q.id] as string}</p>
                </div>
              ))}
              {entry.notes ? <p className="whitespace-pre-wrap text-muted-foreground">{entry.notes}</p> : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
