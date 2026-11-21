"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { QuestionEditor } from "@/components/hiring/form-builder";
import { republishAll, saveSharedSet } from "@/lib/actions/admin/hiring";
import type { SharedSet } from "@/lib/hiring/compose";
import {
  QUESTION_TYPES,
  REQUIRED_STANDARD,
  STANDARD_FIELDS,
  hasOptions,
  isStandardField,
  questionIdFor,
  standardQuestion,
  type Question,
  type QuestionType,
  type StandardField,
} from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

const ADDABLE_TYPES = (Object.keys(QUESTION_TYPES) as QuestionType[]).filter((type) => !["email", "phone", "section"].includes(type));

const HINT: Record<string, string> = {
  basics: "Asked by every role first.",
  full_time: "Asked when an applicant chooses a full-time job.",
  internship: "Asked when an applicant chooses an internship.",
  part_time: "Asked when an applicant chooses part-time.",
  closing: "Asked by every role at the end.",
};

// The questions every role shares, edited once. Roles pick up a change the
// next time their form is published.
export function SharedSetsEditor({ sets, usage }: { sets: SharedSet[]; usage: Record<string, number> }) {
  const [active, setActive] = useState<string>(sets[0]?.key ?? "basics");
  const set = sets.find((item) => item.key === active) ?? sets[0];
  const allIds = sets.flatMap((item) => item.questions.map((question) => question.id));
  // Part-time stays out of the way until a role takes part-time applicants.
  const shown = sets.filter((item) => item.key !== "part_time" || (usage.part_time ?? 0) > 0 || item.key === active);
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-edge">
        {shown.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === active}
            onClick={() => setActive(item.key)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2.5 text-sm transition-colors",
              item.key === active ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.title} <span className="text-muted-foreground tabular-nums">{item.questions.length}</span>
          </button>
        ))}
      </div>
      {set && <SetEditor key={set.key} set={set} otherIds={allIds} usedBy={usage[set.key] ?? 0} />}
    </div>
  );
}

function SetEditor({ set, otherIds, usedBy }: { set: SharedSet; otherIds: string[]; usedBy: number }) {
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  const [title, setTitle] = useState(set.title);
  const [questions, setQuestions] = useState<Question[]>(set.questions);
  const [selectedId, setSelectedId] = useState<string | null>(set.questions[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const selected = questions.find((question) => question.id === selectedId) ?? null;
  const used = new Set([...otherIds, ...questions.map((question) => question.id)]);
  const missingStandard = (Object.keys(STANDARD_FIELDS) as StandardField[]).filter((id) => id !== "position_type" && id !== "applied_role" && !used.has(id));

  function update(next: Question[]) {
    setQuestions(next);
    setDirty(true);
  }

  function add(type: QuestionType) {
    const id = questionIdFor(`question ${questions.length + 1}`, used, "s");
    update([...questions, { id, label: "New question", type, required: false, role: "detail", ...(hasOptions(type) ? { options: ["Option 1", "Option 2"] } : {}) }]);
    setSelectedId(id);
  }

  function move(id: string, by: -1 | 1) {
    const index = questions.findIndex((question) => question.id === id);
    const target = index + by;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
  }

  function save() {
    startTransition(async () => {
      const result = await saveSharedSet(set.key, title, questions);
      if (!result.ok) return void toast.error(result.error);
      setDirty(false);
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="text-xs text-muted-foreground" htmlFor="set-title">
            Section title applicants see
          </label>
          <Input id="set-title" value={title} maxLength={120} className="w-72" onChange={(event) => { setTitle(event.target.value); setDirty(true); }} />
          <p className="text-[13px] text-muted-foreground">
            {HINT[set.key]} Used by {usedBy} {usedBy === 1 ? "role" : "roles"}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <Badge variant="warning">Unsaved changes</Badge>}
          <Button onClick={save} disabled={pending || !dirty}>
            Save
          </Button>
        </div>
      </div>

      {saved && <RepublishBanner onDone={() => setSaved(false)} />}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_440px] flex-col gap-2">
          {questions.length === 0 && (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">No questions in this set yet.</CardContent>
            </Card>
          )}
          <ul className="flex flex-col gap-2">
            {questions.map((question, index) => (
              <li key={question.id}>
                <div className={cn("flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5", question.id === selectedId ? "border-foreground shadow-sm" : "border-edge hover:bg-fill-subtle")}>
                  <button type="button" onClick={() => setSelectedId(question.id)} className={cn("flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left outline-none focus-visible:underline", question.hidden && "opacity-50")}>
                    <span className="w-full truncate text-sm font-medium">
                      {question.label}
                      {question.required && <span className="text-danger"> *</span>}
                    </span>
                    <span className="text-xs text-muted-foreground">{QUESTION_TYPES[question.type]}</span>
                  </button>
                  {question.role === "glance" && <Badge variant="info">Column</Badge>}
                  {question.hidden && <Badge variant="neutral">Hidden</Badge>}
                  <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${question.label} up`} disabled={index === 0} onClick={() => move(question.id, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${question.label} down`} disabled={index === questions.length - 1} onClick={() => move(question.id, 1)}>
                    <ArrowDown />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="self-start border-dashed">
                <Plus data-icon="inline-start" />
                Add question
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel>Question</DropdownMenuLabel>
              {ADDABLE_TYPES.map((type) => (
                <DropdownMenuItem key={type} onSelect={() => add(type)}>
                  {QUESTION_TYPES[type]}
                </DropdownMenuItem>
              ))}
              {missingStandard.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Standard field</DropdownMenuLabel>
                  {missingStandard.map((id) => (
                    <DropdownMenuItem
                      key={id}
                      onSelect={() => {
                        update([...questions, standardQuestion(id)]);
                        setSelectedId(id);
                      }}
                    >
                      {STANDARD_FIELDS[id].label}
                    </DropdownMenuItem>
                  ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <aside className="flex min-w-0 flex-[1_1_340px] flex-col lg:sticky lg:top-4 lg:max-w-md lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] [&>*]:shrink-0">
          {selected ? (
            <QuestionEditor
              key={selected.id}
              question={selected}
              earlier={questions.slice(0, questions.findIndex((question) => question.id === selected.id))}
              onChange={(change) => update(questions.map((question) => (question.id === selected.id ? { ...question, ...change } : question)))}
              onRemove={
                REQUIRED_STANDARD.includes(selected.id as StandardField)
                  ? null
                  : () => {
                      const next = questions.filter((question) => question.id !== selected.id);
                      update(next);
                      setSelectedId(next[0]?.id ?? null);
                    }
              }
              onDuplicate={isStandardField(selected.id) ? null : null}
            />
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">Choose a question to edit it.</CardContent>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

/** After saving: the change only reaches applicants once roles are published again. */
function RepublishBanner({ onDone }: { onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-ok/10 px-4 py-3 text-sm ring-1 ring-inset ring-ok/30">
      <span className="min-w-0 flex-1">Saved. Applicants see the change once each role&apos;s form is published again.</span>
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await republishAll();
            if (!result.ok) return void toast.error(result.error);
            if (result.failed.length) toast.error(`Published ${result.published}. Not published: ${result.failed.join("; ")}`);
            else toast.success(result.published ? `Published ${result.published} roles.` : "No roles have a live form yet.");
            onDone();
          })
        }
      >
        Republish live roles
      </Button>
      <Button size="sm" variant="ghost" onClick={onDone}>
        Later
      </Button>
    </div>
  );
}
