"use client";

import { EmptyState } from "@/components/shared/empty-state";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HoverCard } from "radix-ui";
import { ArrowDown, ArrowUp, Briefcase, Building2, CalendarDays, Copy, ExternalLink, Eye, EyeOff, GitFork, Globe, Heading, Link2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { publishForm, saveDraftForm, updateOpening } from "@/lib/actions/admin/hiring";
import { ApplyField, type ApplyAnswer } from "@/components/hiring/apply-field";
import { ROLE_SECTION, SHARED_SETS, SHARED_SET_KEYS, composeForm, sectionOrder, withSection, type SectionKey, type SharedSet } from "@/lib/hiring/compose";
import {
  POSITION_TYPES,
  QUESTION_TYPES,
  REQUIRED_STANDARD,
  STANDARD_FIELDS,
  WORK_TYPES,
  canBeMustHave,
  hasOptions,
  isStandardField,
  normalizeQuestions,
  optionsOf,
  questionIdFor,
  slugify,
  standardQuestion,
  type PositionType,
  type Question,
  type QuestionType,
  type StandardField,
  type WorkType,
} from "@/lib/hiring/schema";
import type { OpeningDetail } from "@/lib/hiring/types";
import { LINK_SOURCES, careersLink, careersPath } from "@/lib/hiring/links";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const ROLE_TYPES = (Object.keys(QUESTION_TYPES) as QuestionType[]).filter((type) => type !== "email" && type !== "phone");

export function FormBuilder({ opening, sharedSets, careersUrl }: { opening: OpeningDetail; sharedSets: SharedSet[]; careersUrl: string | null }) {
  const router = useRouter();
  const [questions, setQuestions] = useState<Question[]>(opening.draftQuestions);
  const [selectedId, setSelectedId] = useState<string | null>(opening.draftQuestions[0]?.id ?? null);
  // Below lg the editor has no column of its own: it opens as a sheet from
  // the bottom when a question is tapped.
  const [phone, setPhone] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const apply = () => setPhone(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  const pick = (id: string) => {
    setSelectedId(id);
    setEditorOpen(true);
  };
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();

  const selected = questions.find((question) => question.id === selectedId) ?? null;
  // Everything asked apart from this role's own questions.
  const shared = useMemo(
    () => composeForm({ title: opening.title, positionTypes: opening.positionTypes, sharedSets: opening.sharedSets, questions: [] }, sharedSets),
    [opening.title, opening.positionTypes, opening.sharedSets, sharedSets],
  );
  const sharedIds = shared.map((question) => question.id);
  const missingStandard = (Object.keys(STANDARD_FIELDS) as StandardField[]).filter(
    (id) => id !== "position_type" && id !== "applied_role" && !questions.some((question) => question.id === id) && !shared.some((question) => question.id === id),
  );
  // Shared sections placed before this role's questions can be depended on.
  const before = useMemo(() => {
    const order = sectionOrder(opening.sharedSets);
    const full = composeForm(
      { title: opening.title, positionTypes: opening.positionTypes, sharedSets: opening.sharedSets, questions: [{ id: "__mark", label: "x", type: "short_text", required: false, role: "detail" }] },
      sharedSets,
    );
    const mark = full.findIndex((question) => question.id === "__mark");
    return order.includes(ROLE_SECTION) && mark >= 0 ? full.slice(0, Math.max(0, mark - 1)) : shared;
  }, [opening.title, opening.positionTypes, opening.sharedSets, sharedSets, shared]);
  const check = useMemo(() => normalizeQuestions([...shared, ...questions], { forPublish: true }), [shared, questions]);
  const hiddenCount = questions.filter((question) => question.hidden && question.type !== "section").length;

  function update(next: Question[]) {
    setQuestions(next);
    setDirty(true);
  }

  function patch(id: string, change: Partial<Question>) {
    update(questions.map((question) => (question.id === id ? { ...question, ...change } : question)));
  }

  function move(id: string, by: -1 | 1) {
    const index = questions.findIndex((question) => question.id === id);
    const target = index + by;
    if (index < 0 || target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    update(next);
  }

  function add(type: QuestionType) {
    const label = type === "section" ? "New section" : "New question";
    const id = questionIdFor(`${label} ${questions.length + 1}`, [...sharedIds, ...questions.map((question) => question.id)]);
    const question: Question = { id, label, type, required: false, role: "detail", ...(hasOptions(type) ? { options: ["Option 1", "Option 2"] } : {}) };
    update([...questions, question]);
    pick(id);
  }

  function addStandard(id: StandardField) {
    update([...questions, standardQuestion(id)]);
    pick(id);
  }

  function duplicate(question: Question) {
    const id = questionIdFor(question.label, [...sharedIds, ...questions.map((item) => item.id)]);
    const copy: Question = { ...question, id, role: question.role === "standard" ? "detail" : question.role, label: `${question.label} (copy)` };
    const index = questions.findIndex((item) => item.id === question.id);
    update([...questions.slice(0, index + 1), copy, ...questions.slice(index + 1)]);
    pick(id);
  }

  function remove(id: string) {
    const index = questions.findIndex((question) => question.id === id);
    // Questions that depended on it are asked always from now on.
    const next = questions.filter((question) => question.id !== id).map((question) => (question.showIf?.questionId === id ? { ...question, showIf: undefined } : question));
    update(next);
    setSelectedId(next[Math.min(index, next.length - 1)]?.id ?? null);
    setEditorOpen(false);
  }

  function save(then?: () => void) {
    startTransition(async () => {
      const result = await saveDraftForm(opening.id, questions);
      if (!result.ok) return void toast.error(result.error);
      setDirty(false);
      if (then) then();
      else {
        toast.success("Draft saved. Applicants still see the published form.");
        router.refresh();
      }
    });
  }

  function publish() {
    if (!check.ok) return void toast.error(check.error);
    save(async () => {
      const result = await publishForm(opening.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Published version ${result.version}.`);
      router.refresh();
    });
  }

  const editor = selected ? (
    <QuestionEditor
      key={selected.id}
      question={selected}
      earlier={[...before, ...questions.slice(0, questions.findIndex((question) => question.id === selected.id))]}
      onChange={(change) => patch(selected.id, change)}
      onRemove={REQUIRED_STANDARD.includes(selected.id as StandardField) ? null : () => remove(selected.id)}
      onDuplicate={isStandardField(selected.id) ? null : () => duplicate(selected)}
    />
  ) : null;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <OpeningSettings opening={opening} careersUrl={careersUrl} />
        <SectionsPanel opening={opening} sharedSets={sharedSets} ownCount={questions.filter((question) => question.type !== "section" && !question.hidden).length} />
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold">{opening.title}&apos;s questions</h2>
            <p className="text-[13px] text-muted-foreground">
              {opening.version ? `Live: version ${opening.version}. Earlier applicants keep the wording they answered.` : "Nothing is public until you publish."}
              {hiddenCount > 0 ? ` ${hiddenCount} hidden.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dirty ? <Badge variant="warning">Unsaved changes</Badge> : null}
            <Button variant="outline" asChild>
              <Link href={`/hiring/careers/${opening.slug}`}>
                <Eye data-icon="inline-start" />
                Preview
              </Link>
            </Button>
            <Button variant="outline" onClick={() => save()} disabled={pending || !dirty}>
              Save draft
            </Button>
            <Button onClick={publish} disabled={pending}>
              {opening.version ? `Publish version ${opening.version + 1}` : "Publish and open"}
            </Button>
          </div>
        </div>
        {!check.ok && <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">Before publishing: {check.error}</p>}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="flex min-w-0 flex-col gap-2">
            {questions.length === 0 && (
              <div className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted-foreground">
                No questions of this role&apos;s own yet. Applicants get the shared sections only.
              </div>
            )}
            <ul className="flex flex-col gap-1.5">
              {questions.map((question, index) => {
                const on = question.id === selectedId;
                const section = question.type === "section";
                const nested = !section && questions.slice(0, index).some((item) => item.type === "section");
                const source = question.showIf ? [...before, ...questions].find((item) => item.id === question.showIf!.questionId) : null;
                return (
                  <li key={question.id} className={cn(nested && "ml-4", section && index > 0 && "mt-3")}>
                    <div
                      className={cn(
                        "group/row flex items-center gap-1 rounded-xl border py-2 pr-1.5 pl-3 transition-colors",
                        section ? "bg-fill-subtle" : "bg-card",
                        on ? "border-foreground shadow-sm" : "border-edge hover:bg-fill-subtle",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => pick(question.id)}
                        className={cn("flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left outline-none focus-visible:underline", question.hidden && "opacity-50")}
                      >
                        <span className={cn("w-full truncate text-sm", section ? "font-semibold" : "font-medium")}>
                          {question.label}
                          {question.required && <span className="text-danger"> *</span>}
                        </span>
                        <span className="flex w-full items-center gap-1.5 truncate text-xs text-muted-foreground">
                          {section ? "Section" : QUESTION_TYPES[question.type]}
                          {source && (
                            <span className="truncate text-info" title={`Asked only when "${source.label}" is ${question.showIf!.values.join(" or ")}`}>
                              · only if {question.showIf!.values.join(" or ")}
                            </span>
                          )}
                        </span>
                      </button>
                      {question.role === "glance" && <Badge variant="info">Column</Badge>}
                      {question.hidden && <Badge variant="neutral">Hidden</Badge>}
                      <div className="flex opacity-60 transition-opacity group-hover/row:opacity-100">
                        {!REQUIRED_STANDARD.includes(question.id as StandardField) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={question.hidden ? `Show ${question.label}` : `Hide ${question.label}`}
                            title={question.hidden ? "Show to applicants" : "Hide from applicants"}
                            onClick={() => patch(question.id, { hidden: question.hidden ? undefined : true })}
                          >
                            {question.hidden ? <EyeOff /> : <Eye />}
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${question.label} up`} disabled={index === 0} onClick={() => move(question.id, -1)}>
                          <ArrowUp />
                        </Button>
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`Move ${question.label} down`} disabled={index === questions.length - 1} onClick={() => move(question.id, 1)}>
                          <ArrowDown />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="border-dashed">
                    <Plus data-icon="inline-start" />
                    Add question
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  {ROLE_TYPES.filter((type) => type !== "section").map((type) => (
                    <DropdownMenuItem key={type} onSelect={() => add(type)}>
                      {QUESTION_TYPES[type]}
                    </DropdownMenuItem>
                  ))}
                  {missingStandard.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel>Standard field</DropdownMenuLabel>
                      {missingStandard.map((id) => (
                        <DropdownMenuItem key={id} onSelect={() => addStandard(id)}>
                          {STANDARD_FIELDS[id].label}
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="ghost" onClick={() => add("section")}>
                <Heading data-icon="inline-start" />
                Add section
              </Button>
            </div>
          </div>

          {phone ? (
            <Sheet open={editorOpen && selected !== null} onOpenChange={setEditorOpen}>
              <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto rounded-t-2xl p-4 pt-3">
                <SheetHeader className="sr-only">
                  <SheetTitle>Edit question</SheetTitle>
                  <SheetDescription>Wording, type, options and visibility of the chosen question.</SheetDescription>
                </SheetHeader>
                {selected ? editor : null}
              </SheetContent>
            </Sheet>
          ) : (
            <aside className="flex min-w-0 flex-col lg:sticky lg:top-4 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] [&>*]:shrink-0">
              {selected ? (
                editor
              ) : (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">Choose a question to edit it.</CardContent>
                </Card>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

export function QuestionEditor({
  question,
  earlier,
  onChange,
  onRemove,
  onDuplicate,
}: {
  question: Question;
  /** Earlier questions (sections included), which this one can depend on. */
  earlier: Question[];
  onChange: (change: Partial<Question>) => void;
  onRemove: (() => void) | null;
  onDuplicate: (() => void) | null;
}) {
  const standard = isStandardField(question.id);
  const section = question.type === "section";
  const [optionsText, setOptionsText] = useState((question.options ?? []).join("\n"));
  const [sample, setSample] = useState<ApplyAnswer | undefined>(undefined);
  const offered = optionsOf(question);
  const locked = REQUIRED_STANDARD.includes(question.id as StandardField);

  function setOptions(text: string) {
    setOptionsText(text);
    const options = [...new Set(text.split("\n").map((line) => line.trim()).filter(Boolean))];
    onChange({ options, accepted: question.accepted?.filter((value) => options.includes(value)) });
  }

  function setType(type: QuestionType) {
    const change: Partial<Question> = { type };
    if (hasOptions(type) && !question.options?.length) {
      change.options = ["Option 1", "Option 2"];
      setOptionsText("Option 1\nOption 2");
    }
    if (!hasOptions(type)) change.options = undefined;
    if (question.role === "must" && !canBeMustHave(type)) change.role = "detail";
    change.accepted = undefined;
    setSample(undefined);
    onChange(change);
  }

  return (
    <Card>
      <CardTitleHeader title={section ? "Edit section" : "Edit question"} />
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="q-label">{section ? "Section title" : "Question"}</Label>
          <Textarea id="q-label" rows={section ? 1 : 2} value={question.label} maxLength={300} onChange={(event) => onChange({ label: event.target.value })} />
        </div>
        {!section && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="q-help">Help text (optional)</Label>
            <Input id="q-help" value={question.help ?? ""} maxLength={500} placeholder="Shown under the question" onChange={(event) => onChange({ help: event.target.value || undefined })} />
          </div>
        )}
        {!section && (
          <div className="flex items-end gap-4">
            <div className="flex flex-1 flex-col gap-2">
              <Label>Answer type</Label>
              <Select value={question.type} onValueChange={(value) => setType(value as QuestionType)} disabled={standard}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(standard ? [question.type] : ROLE_TYPES.filter((type) => type !== "section")).map((type) => (
                    <SelectItem key={type} value={type}>
                      {QUESTION_TYPES[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <Switch checked={question.required} disabled={locked} onCheckedChange={(checked) => onChange({ required: checked })} />
              Required
            </label>
          </div>
        )}

        {hasOptions(question.type) && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="q-options">Options, one per line</Label>
            <Textarea id="q-options" rows={Math.min(8, Math.max(3, offered.length + 1))} value={optionsText} onChange={(event) => setOptions(event.target.value)} />
          </div>
        )}

        {!section && (
          <div className="flex flex-col gap-2">
            <span className="label-eyebrow">How applicants see it</span>
            <div className="rounded-xl bg-background p-4 ring-1 ring-inset ring-edge">
              <ApplyField question={{ ...question, label: question.label || "Question" }} value={sample} onChange={setSample} fileName={typeof sample === "string" && sample ? sample : undefined} />
            </div>
          </div>
        )}

        <ConditionEditor question={question} earlier={earlier} onChange={onChange} />

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <ToggleRow
            label={section ? "Hide this section" : "Hide from applicants"}
            hint={
              locked
                ? "Every form asks this."
                : section
                  ? "Kept here with its questions, but not asked. Turn it back on any time."
                  : "Kept here, but not asked. Questions that depend on it are hidden too."
            }
            checked={question.hidden === true}
            disabled={locked}
            onChange={(checked) => onChange({ hidden: checked || undefined })}
          />
          {!section && !standard && (
            <ToggleRow
              label="Show as a column"
              hint="Adds this answer to the applicants table so you can compare people without opening each one. Every answer is on the applicant's page either way."
              checked={question.role === "glance"}
              onChange={(checked) => onChange({ role: checked ? "glance" : "detail", accepted: undefined })}
            />
          )}
          {standard && <p className="text-[13px] text-muted-foreground">Standard field: saved in its own column, so it can be filtered and compared across every role.</p>}
        </div>

        <div className="flex justify-between gap-2 border-t border-line pt-4">
          {onRemove ? (
            <Button variant="ghost" className="text-destructive" onClick={onRemove}>
              <Trash2 data-icon="inline-start" />
              Remove
            </Button>
          ) : (
            <span />
          )}
          {onDuplicate && (
            <Button variant="outline" onClick={onDuplicate}>
              <Copy data-icon="inline-start" />
              Duplicate
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ToggleRow({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className={cn("flex items-start justify-between gap-4", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-[13px] leading-snug text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-0.5" />
    </label>
  );
}

/** "Ask only when…": a question or section that depends on an earlier answer. */
function ConditionEditor({ question, earlier, onChange }: { question: Question; earlier: Question[]; onChange: (change: Partial<Question>) => void }) {
  const sources = earlier.filter((item) => canBeMustHave(item.type));
  const source = question.showIf ? sources.find((item) => item.id === question.showIf!.questionId) : null;
  const on = !!question.showIf;
  const noun = question.type === "section" ? "section" : "question";

  // Earlier questions grouped under the section they sit in, so long forms stay readable.
  const groups: { title: string; items: Question[] }[] = [];
  for (const item of earlier) {
    if (item.type === "section") groups.push({ title: item.label, items: [] });
    else if (canBeMustHave(item.type)) {
      if (groups.length === 0) groups.push({ title: "First questions", items: [] });
      groups[groups.length - 1].items.push(item);
    }
  }

  if (sources.length === 0) {
    return (
      <div className="flex flex-col gap-1 rounded-xl bg-fill-subtle px-3 py-2.5">
        <span className="text-sm font-medium">Always asked</span>
        <span className="text-[13px] text-muted-foreground">To ask this only after a certain answer, add a choice or yes/no question before it.</span>
      </div>
    );
  }

  const values = question.showIf?.values ?? [];
  return (
    <div className={cn("flex flex-col gap-3 rounded-xl p-3 ring-1 ring-inset transition-colors", on ? "bg-info/5 ring-info/30" : "ring-edge")}>
      <ToggleRow
        label={`Ask this ${noun} only after a certain answer`}
        hint={on ? "Applicants who answer differently skip it." : `Right now every applicant sees this ${noun}.`}
        checked={on}
        onChange={(checked) => {
          if (!checked) return onChange({ showIf: undefined });
          const first = sources[sources.length - 1];
          onChange({ showIf: { questionId: first.id, values: optionsOf(first).slice(0, 1) } });
        }}
      />
      {on && (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">When the answer to</span>
            <Select
              value={source?.id ?? ""}
              onValueChange={(value) => {
                const picked = sources.find((item) => item.id === value);
                onChange({ showIf: { questionId: value, values: picked ? optionsOf(picked).slice(0, 1) : [] } });
              }}
            >
              <SelectTrigger className="h-auto min-h-9 w-full py-2 text-left whitespace-normal [&>span]:line-clamp-none">
                <SelectValue placeholder="Choose a question" />
              </SelectTrigger>
              <SelectContent className="max-w-[min(32rem,90vw)]">
                {groups
                  .filter((group) => group.items.length > 0)
                  .map((group) => (
                    <SelectGroup key={group.title}>
                      <SelectLabel>{group.title}</SelectLabel>
                      {group.items.map((item) => (
                        <SelectItem key={item.id} value={item.id} className="whitespace-normal">
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
              </SelectContent>
            </Select>
          </div>
          {source && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">is any of</span>
              <div className="flex flex-wrap gap-1.5">
                {optionsOf(source).map((option) => {
                  const picked = values.includes(option);
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={picked}
                      onClick={() =>
                        onChange({ showIf: { questionId: source.id, values: picked ? values.filter((value) => value !== option) : [...values, option] } })
                      }
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[13px] transition-colors",
                        picked ? "border-foreground bg-foreground text-background" : "border-input hover:bg-fill-subtle",
                      )}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
              <p className="text-[13px] text-muted-foreground">
                {values.length === 0
                  ? "Pick at least one answer."
                  : `Asked only when "${source.label}" is ${values.map((value) => `"${value}"`).join(" or ")}.`}
                {question.type === "section" ? " Applies to every question in this section." : ""}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Payload for updateOpening with one thing changed. */
function roleUpdate(opening: OpeningDetail, change: { sharedSets?: string[] }) {
  return {
    title: opening.title,
    slug: opening.slug,
    workType: opening.workType,
    positionTypes: opening.positionTypes,
    description: opening.description ?? "",
    closesOn: opening.closesOn,
    aiGuide: opening.aiGuide ?? "",
    ...change,
  };
}

/** The form's sections in the order applicants meet them: shared ones turn on and off, all of them move. */
function SectionsPanel({ opening, sharedSets, ownCount }: { opening: OpeningDetail; sharedSets: SharedSet[]; ownCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [order, setOrder] = useState<SectionKey[]>(() => sectionOrder(opening.sharedSets));
  const byKey = new Map(sharedSets.map((set) => [set.key, set]));
  // Position sections only matter for the position types this role takes.
  const applies = (key: SectionKey) => {
    const meta = SHARED_SETS.find((item) => item.key === key);
    return !meta?.position || opening.positionTypes.includes(meta.position);
  };
  const offKeys = SHARED_SET_KEYS.filter((key) => !order.includes(key) && applies(key));
  const several = opening.positionTypes.length > 1;
  const shown = order.filter(applies);

  function persist(next: SectionKey[]) {
    setOrder(next);
    startTransition(async () => {
      const result = await updateOpening(opening.id, roleUpdate(opening, { sharedSets: next }));
      if (!result.ok) {
        setOrder(sectionOrder(opening.sharedSets));
        return void toast.error(result.error);
      }
      router.refresh();
    });
  }

  function move(key: SectionKey, by: -1 | 1) {
    // Moves past sections that don't apply to this role, which stay where they are.
    const visible = shown;
    const at = visible.indexOf(key);
    const swapWith = visible[at + by];
    if (!swapWith) return;
    const next = [...order];
    const i = next.indexOf(key);
    const j = next.indexOf(swapWith);
    [next[i], next[j]] = [next[j], next[i]];
    persist(next);
  }

  return (
    <Card className="h-full">
      <CardTitleHeader
        title="Form sections"
        aside={
          <Link href="/hiring/shared" className="text-[13px] font-medium text-foreground underline-offset-4 hover:underline">
            Edit shared questions
          </Link>
        }
      />
      <CardContent className="flex flex-col gap-3">
        <p className="text-[13px] text-muted-foreground">
          In the order applicants see them, one step each. Hover a section to see its questions.
        </p>
        <ol className="flex flex-col gap-1.5">
          {shown.map((key, index) => {
            const own = key === ROLE_SECTION;
            const set = own ? null : byKey.get(key);
            const questions = own ? null : (set?.questions ?? []).filter((question) => !question.hidden && question.type !== "section");
            const position = SHARED_SETS.find((item) => item.key === key)?.position ?? null;
            // Where the applicant picks a position: just before the first section that depends on it.
            const firstPosition = several && position !== null && shown.findIndex((item) => SHARED_SETS.find((meta) => meta.key === item)?.position) === index;
            return (
              <li key={key} className="flex flex-col gap-1.5">
                {firstPosition && (
                  <div className="flex items-center gap-2 rounded-lg border border-dashed border-info/40 bg-info/5 py-2 pr-2 pl-2.5">
                    <GitFork className="size-4 shrink-0 text-info" />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[13px] font-medium">Applicant chooses: {opening.positionTypes.map((type) => POSITION_TYPES[type]).join(" or ")}</span>
                      <span className="text-xs text-muted-foreground">They only see the details section for what they choose.</span>
                    </span>
                  </div>
                )}
                <div className={cn("flex items-center gap-2 rounded-lg border py-1.5 pr-1 pl-2.5", own ? "border-foreground/40 bg-fill-subtle" : "border-edge")}>
                  <span className="w-4 text-center text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                  <SectionPreview title={own ? `${opening.title}'s questions` : (set?.title ?? key)} questions={questions}>
                    <span className="flex min-w-0 flex-1 cursor-default flex-col">
                      <span className="truncate text-sm font-medium">{own ? `${opening.title}'s questions` : set?.title}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {own
                          ? `${ownCount} ${ownCount === 1 ? "question" : "questions"} · everyone · edited below`
                          : `${questions!.length} shared ${questions!.length === 1 ? "question" : "questions"} · ${several && position ? `only ${POSITION_TYPES[position].toLowerCase()} applicants` : "everyone"}`}
                      </span>
                    </span>
                  </SectionPreview>
                  <div className="flex">
                    {!own && (
                      <Button variant="ghost" size="icon" className="size-7" disabled={pending} aria-label={`Remove ${set?.title} from this form`} title="Remove from this form" onClick={() => persist(order.filter((item) => item !== key))}>
                        <X />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="size-7" disabled={pending || index === 0} aria-label="Move up" onClick={() => move(key, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-7" disabled={pending || index === shown.length - 1} aria-label="Move down" onClick={() => move(key, 1)}>
                      <ArrowDown />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {offKeys.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {offKeys.map((key) => (
              <Button key={key} variant="outline" size="sm" className="border-dashed" disabled={pending} onClick={() => persist(withSection(order, key))}>
                <Plus data-icon="inline-start" />
                {byKey.get(key)?.title ?? key}
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** A section's questions on hover, so it's clear what turning it on adds. */
function SectionPreview({ title, questions, children }: { title: string; questions: Question[] | null; children: React.ReactNode }) {
  if (!questions) return <>{children}</>;
  return (
    <HoverCard.Root openDelay={150} closeDelay={50}>
      <HoverCard.Trigger asChild>{children}</HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content side="left" align="start" sideOffset={8} className="z-50 w-80 rounded-xl border border-edge bg-popover p-3 text-popover-foreground shadow-lg">
          <p className="mb-2 text-sm font-medium">{title}</p>
          {questions.length === 0 ? (
            <EmptyState size="sm" title="No questions yet" className="py-4" />
          ) : (
            <ol className="flex flex-col gap-1.5">
              {questions.map((question) => (
                <li key={question.id} className="flex flex-col">
                  <span className="text-[13px] leading-snug">
                    {question.label}
                    {question.required && <span className="text-danger"> *</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{QUESTION_TYPES[question.type]}</span>
                </li>
              ))}
            </ol>
          )}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

function OpeningSettings({ opening, careersUrl }: { opening: OpeningDetail; careersUrl: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(opening.version === null && opening.draftQuestions.length === 0);
  const [title, setTitle] = useState(opening.title);
  const [slug, setSlug] = useState(opening.slug);
  const [workType, setWorkType] = useState<WorkType>(opening.workType);
  const [positions, setPositions] = useState<PositionType[]>(opening.positionTypes);
  const [closesOn, setClosesOn] = useState(opening.closesOn ?? "");
  const [description, setDescription] = useState(opening.description ?? "");
  const [aiGuide, setAiGuide] = useState(opening.aiGuide ?? "");
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await updateOpening(opening.id, { title, slug, workType, positionTypes: positions, description, closesOn: closesOn || null, aiGuide });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Role saved.");
      setEditing(false);
      router.refresh();
    });
  }

  const facts: { icon: React.ReactNode; text: string }[] = [
    { icon: opening.workType === "remote" ? <Globe /> : <Building2 />, text: WORK_TYPES[opening.workType] },
    { icon: <Briefcase />, text: opening.positionTypes.map((type) => POSITION_TYPES[type]).join(" · ") },
    { icon: <CalendarDays />, text: opening.closesOn ? `Closes ${opening.closesOn}` : "No closing date" },
  ];

  return (
    <Card className="flex h-full flex-col">
      <CardTitleHeader
        title="Role details"
        aside={
          !editing && (
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
          )
        }
      />
      <CardContent className="flex flex-1 flex-col">
        {!editing ? (
          <div className="flex flex-1 flex-col gap-4">
            <ul className="flex flex-wrap gap-1.5">
              {facts.map((fact) => (
                <li key={fact.text} className="flex items-center gap-1.5 rounded-md bg-fill-active px-2 py-1 text-[13px] [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
                  {fact.icon}
                  {fact.text}
                </li>
              ))}
            </ul>
            {opening.description ? (
              <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{opening.description}</p>
            ) : (
              <button type="button" onClick={() => setEditing(true)} className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                Add a short description for applicants
              </button>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <ShareLinks opening={opening} careersUrl={careersUrl} />
              <Button variant="outline" size="sm" asChild>
                <Link href={`/hiring/careers/${opening.slug}`}>
                  <Eye data-icon="inline-start" />
                  Preview and test
                </Link>
              </Button>
              <span className="ml-auto truncate font-mono text-xs text-muted-foreground">/{opening.slug}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="o-title">Role</Label>
                <Input id="o-title" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="o-slug">Link name</Label>
                <Input id="o-slug" value={slug} maxLength={60} onChange={(event) => setSlug(slugify(event.target.value) || event.target.value.toLowerCase())} />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Work type</Label>
                <Select value={workType} onValueChange={(value) => setWorkType(value as WorkType)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(WORK_TYPES) as WorkType[]).map((value) => (
                      <SelectItem key={value} value={value}>
                        {WORK_TYPES[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="o-closes">Closes on (optional)</Label>
                <Input id="o-closes" type="date" value={closesOn} onChange={(event) => setClosesOn(event.target.value)} />
              </div>
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Positions</legend>
              <div className="flex flex-wrap gap-4">
                {(Object.keys(POSITION_TYPES) as PositionType[]).map((value) => (
                  <label key={value} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={positions.includes(value)}
                      onCheckedChange={(checked) => setPositions((current) => (checked === true ? [...new Set([...current, value])] : current.filter((item) => item !== value)))}
                    />
                    {POSITION_TYPES[value]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-col gap-2">
              <Label htmlFor="o-description">Short description for applicants (optional)</Label>
              <Textarea id="o-description" rows={3} maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="o-guide">Notes for the AI review (optional): anything the role&apos;s brief doesn&apos;t cover</Label>
              <Textarea id="o-guide" rows={2} maxLength={4000} value={aiGuide} onChange={(event) => setAiGuide(event.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
                Cancel
              </Button>
              <Button onClick={save} disabled={pending || positions.length === 0}>
                Save
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The role's public links, in a popover so they don't crowd the card: one for
 * the role, one per position when it takes more than one (an internship post
 * goes straight to the internship questions), and a source to record where
 * applicants came from.
 */
function ShareLinks({ opening, careersUrl }: { opening: OpeningDetail; careersUrl: string | null }) {
  const [source, setSource] = useState<string>("none");
  const variants: { label: string; hint: string; position: PositionType | null }[] = [
    { label: "Whole role", hint: opening.positionTypes.length > 1 ? "Applicants choose the position" : POSITION_TYPES[opening.positionTypes[0]], position: null },
    ...(opening.positionTypes.length > 1
      ? opening.positionTypes.map((type) => ({ label: POSITION_TYPES[type], hint: `Starts on ${POSITION_TYPES[type].toLowerCase()}, skips the choice`, position: type }))
      : []),
  ];
  const options = (position: PositionType | null) => ({ position, source: source === "none" ? null : source });

  async function copy(position: PositionType | null) {
    const full = careersLink(careersUrl, opening.slug, options(position));
    const link = full ?? careersPath(opening.slug, options(position));
    try {
      await navigator.clipboard.writeText(link);
      toast.success(full ? "Link copied." : "Copied the path. This organization has no careers site linked yet.");
    } catch {
      toast.error(link);
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm">
          <Link2 data-icon="inline-start" />
          Share
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-96 flex-col gap-3 p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Links to share</span>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger size="sm" className="w-auto" aria-label="Where it's posted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="none">Any source</SelectItem>
              {LINK_SOURCES.map((item) => (
                <SelectItem key={item} value={item}>
                  Posted on {item[0].toUpperCase() + item.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ul className="flex flex-col gap-1">
          {variants.map((variant) => {
            const path = careersPath(opening.slug, options(variant.position));
            return (
              <li key={variant.label} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-fill-subtle">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13px] font-medium">{variant.label}</span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground" title={path}>
                    {path}
                  </span>
                </span>
                <Button variant="ghost" size="icon" className="size-7" aria-label={`Copy the ${variant.label.toLowerCase()} link`} title="Copy" onClick={() => copy(variant.position)}>
                  <Copy />
                </Button>
                <Button variant="ghost" size="icon" className="size-7" asChild>
                  <Link href={`/hiring/careers${path}`} aria-label={`Preview the ${variant.label.toLowerCase()} page`} title="Preview">
                    <ExternalLink />
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
        <p className="text-xs leading-snug text-muted-foreground">
          {source === "none" ? "Pick where you're posting to record it with each application, and skip “How did you hear about us?”." : `Applicants from these links are recorded as coming from ${source[0].toUpperCase() + source.slice(1)}.`}
        </p>
      </PopoverContent>
    </Popover>
  );
}
