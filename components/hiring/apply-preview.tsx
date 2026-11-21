"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { ApplyField, type ApplyAnswer } from "@/components/hiring/apply-field";
import { Button } from "@/components/ui/button";
import { salaryRange } from "@/lib/hiring/format";
import { POSITION_TYPES, WORK_TYPES, activeQuestions, answerText, standardColumns, type PositionType, type Question, type WorkType } from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

type Step = { title: string; questions: Question[] };

/**
 * The application form, one section per step. The steps follow the
 * applicant's answers: choosing "Internship" skips the full-time step, and
 * so on. Used for the preview now and meant for the careers site later.
 */
export function ApplyPreview({
  title,
  description,
  workType,
  positionTypes,
  questions,
  preset = {},
}: {
  title: string;
  description: string | null;
  workType: WorkType;
  positionTypes: PositionType[];
  questions: Question[];
  /** Answers the link already gave (?position=, ?source=): kept, and their questions skipped. */
  preset?: Record<string, ApplyAnswer>;
}) {
  const [answers, setAnswers] = useState<Record<string, ApplyAnswer>>(preset);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState(false);

  // The questions this applicant is asked so far, split at each section heading.
  const steps = useMemo(() => {
    const out: Step[] = [];
    for (const question of activeQuestions(questions, answers)) {
      if (question.id in preset) continue;
      if (question.type === "section") out.push({ title: question.label, questions: [] });
      else {
        if (out.length === 0) out.push({ title: "About you", questions: [] });
        out[out.length - 1].questions.push(question);
      }
    }
    return out.filter((step) => step.questions.length > 0);
  }, [questions, answers, preset]);

  const at = Math.min(index, Math.max(steps.length - 1, 0));
  const step = steps[at];
  const last = at === steps.length - 1;

  function set(id: string, value: ApplyAnswer) {
    setAnswers((current) => ({ ...current, [id]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function check(): boolean {
    const found: Record<string, string> = {};
    for (const question of step?.questions ?? []) {
      const value = answers[question.id];
      const empty = value === undefined || (Array.isArray(value) ? value.length === 0 : !value.trim());
      if (question.required && empty) found[question.id] = question.type === "file" ? "Attach a file." : "This question is required.";
      else if (!empty && question.type === "email" && typeof value === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) found[question.id] = "Enter an email address like name@example.com.";
      else if (!empty && question.type === "link" && typeof value === "string" && !/^https?:\/\/\S+\.\S+/.test(value)) found[question.id] = "Enter a full link, starting with https://";
    }
    setErrors(found);
    if (Object.keys(found).length) document.getElementById(`q-${Object.keys(found)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    return Object.keys(found).length === 0;
  }

  function next() {
    if (!check()) return;
    if (last) setSent(true);
    else {
      setIndex(at + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <header className="flex flex-col gap-2 text-center">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {WORK_TYPES[workType]} · {positionTypes.map((type) => POSITION_TYPES[type]).join(" or ")}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{description}</p>}
      </header>

      {sent ? (
        <div className="surface-card flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center">
          <CheckCircle2 className="size-10 text-ok" />
          <h2 className="text-lg font-semibold">Application sent</h2>
          <p className="max-w-sm text-sm text-muted-foreground">This is what applicants see at the end. In the preview, nothing was saved.</p>
          <TestResult questions={questions} answers={answers} />
          <Button
            variant="outline"
            onClick={() => {
              setAnswers(preset);
              setIndex(0);
              setSent(false);
            }}
          >
            Start again
          </Button>
        </div>
      ) : step ? (
        <div className="surface-card flex flex-col gap-6 rounded-2xl bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">{step.title}</h2>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                Step {at + 1} of {steps.length}
              </span>
            </div>
            <div className="flex gap-1" aria-hidden>
              {steps.map((item, position) => (
                <span key={`${item.title}-${position}`} className={cn("h-1 flex-1 rounded-full transition-colors", position <= at ? "bg-foreground" : "bg-fill-active")} />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-6">
            {step.questions.map((question) => (
              <ApplyField
                key={question.id}
                question={question}
                value={answers[question.id]}
                onChange={(value) => set(question.id, value)}
                error={errors[question.id]}
                fileName={question.type === "file" && typeof answers[question.id] === "string" ? (answers[question.id] as string) || undefined : undefined}
              />
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
            <Button variant="ghost" onClick={() => setIndex(at - 1)} disabled={at === 0}>
              <ArrowLeft data-icon="inline-start" />
              Back
            </Button>
            <Button onClick={next}>
              {last ? "Send application" : "Next"}
              {!last && <ArrowRight data-icon="inline-end" />}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground">This form has no questions yet.</p>
      )}
    </div>
  );
}

/**
 * For testing a form: what this application would become in Dossier, the
 * columns read from the answers (salary as read, position, source) and every
 * answer under its question.
 */
function TestResult({ questions, answers }: { questions: Question[]; answers: Record<string, ApplyAnswer> }) {
  const columns = standardColumns(answers);
  const rows: [string, string | null][] = [
    ["Name", columns.full_name],
    ["Email", columns.email],
    ["WhatsApp", columns.phone],
    ["City", columns.city],
    ["Position", columns.position_type ? POSITION_TYPES[columns.position_type] : null],
    ["Salary", salaryRange(columns.expected_salary, columns.expected_salary_max)],
    ["Can start", columns.start_when],
    ["Source", columns.channel],
  ];
  const asked = activeQuestions(questions, answers).filter((question) => question.type !== "section" && question.role !== "standard");
  return (
    <details className="mt-2 w-full rounded-xl text-left ring-1 ring-edge">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">What Dossier would save</summary>
      <div className="flex flex-col gap-4 border-t border-line px-4 py-3">
        <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={cn("min-w-0 break-words", !value && "text-muted-foreground/60")}>{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
        {asked.length > 0 && (
          <dl className="flex flex-col gap-2 border-t border-line pt-3 text-[13px]">
            {asked.map((question) => (
              <div key={question.id} className="flex flex-col">
                <dt className="text-muted-foreground">{question.label}</dt>
                <dd className="break-words">{answerText(answers[question.id]) || <span className="text-muted-foreground/60">No answer</span>}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </details>
  );
}
