"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ChevronRight, Maximize2, RotateCw } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { reviewApplicant } from "@/lib/actions/admin/hiring-ai";
import { CRITERIA, LEVEL_WEIGHTS, RECOMMENDATION_LABEL, type AiRecommendation, type Criterion, type SavedReview } from "@/lib/ai/applicant-review";
import { ROLE_LEVELS } from "@/lib/ai/role-brief";
import { cn } from "@/lib/utils";

type Ai = SavedReview;

const TICKS = 50;

// Interview and "have a look" share the moving yellow-green band (see .ai-flow
// in globals.css); "not a fit" stays a quiet grey.
const TONE: Record<AiRecommendation, { text: string; fill: string }> = {
  interview: { text: "ai-flow ai-flow-text", fill: "ai-flow" },
  review: { text: "ai-flow ai-flow-text", fill: "ai-flow" },
  reject: { text: "text-muted-foreground", fill: "bg-muted-foreground" },
};

function recommendationOf(ai: Ai | null): AiRecommendation | null {
  const value = ai?.recommendation;
  return value === "interview" || value === "review" || value === "reject" ? value : null;
}

const fromScore = (score: number): AiRecommendation => (score >= 70 ? "interview" : score >= 45 ? "review" : "reject");

/** The score as a small coloured number, for the list and board. */
export function AiScore({ score, className }: { score: number; className?: string }) {
  const tone = score >= 70 ? "text-ok" : score >= 45 ? "text-warn" : "text-muted-foreground";
  return <span className={cn("font-medium tabular-nums", tone, className)}>{score}</span>;
}

/**
 * The score as a row of thin ticks across the whole panel, one per two
 * points, every fifth a little taller. Empty before a review; while thinking
 * they light up one after another in the AI colours.
 */
function Ticks({ score, fill, thinking = false }: { score: number | null; fill: string; thinking?: boolean }) {
  const lit = score === null ? 0 : Math.round(score / (100 / TICKS));
  return (
    <span className="flex h-5 w-full items-end justify-between" aria-hidden>
      {Array.from({ length: TICKS }, (_, index) =>
        thinking ? (
          // The pulse sits on a wrapper so it doesn't fight the colour band's own drift.
          <span key={index} className="flex motion-safe:animate-[ai-tick_1.4s_ease-in-out_infinite]" style={{ animationDelay: `${index * 28}ms` }}>
            <span className={cn("ai-flow w-[3px] rounded-full", index % 5 === 4 ? "h-5" : "h-3.5")} />
          </span>
        ) : (
          <span key={index} className={cn("w-[3px] rounded-full", index % 5 === 4 ? "h-5" : "h-3.5", index < lit ? fill : "bg-fill-active")} />
        ),
      )}
    </span>
  );
}

/** The AI mark: a filled four-point star whose yellow-to-green fill slowly shifts. */
export function AiStar({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" className={cn("size-4 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" className="ai-star-a" stopColor="oklch(0.85 0.17 90)" />
          <stop offset="100%" className="ai-star-b" stopColor="oklch(0.78 0.18 150)" />
        </linearGradient>
      </defs>
      <path d="M12 1C12.9 7.2 16.8 11.1 23 12C16.8 12.9 12.9 16.8 12 23C11.1 16.8 7.2 12.9 1 12C7.2 11.1 11.1 7.2 12 1Z" fill={`url(#${id})`} />
    </svg>
  );
}

function Title() {
  return (
    <span className="flex items-center gap-1.5 text-[13px] font-medium">
      <AiStar />
      AI review
    </span>
  );
}

/** One criterion: its name, a ten-step bar, the score and the model's note (in full on hover, or wrapped when `full`). */
function CriterionRow({ name, score, note, weight, compact, full = false }: { name: string; score: number; note: string; weight: number; compact: boolean; full?: boolean }) {
  const tone = score >= 7 ? "bg-ok" : score >= 4.5 ? "bg-warn" : "bg-muted-foreground/60";
  const row = (
    <div className={cn("grid items-center gap-x-3 gap-y-1", full ? "grid-cols-[minmax(0,1fr)_5.5rem_2.5rem]" : "grid-cols-[minmax(0,10rem)_5.5rem_2.5rem_minmax(0,1fr)] max-sm:grid-cols-[minmax(0,1fr)_5.5rem_2.5rem]")}>
      <span className={cn("text-[13px]", !full && "truncate")}>
        {name}
        {full && <span className="ml-1.5 text-[11px] text-muted-foreground">counts {weight}%</span>}
      </span>
      <span className="flex gap-[3px]" aria-hidden>
        {Array.from({ length: 10 }, (_, index) => (
          <span key={index} className={cn("h-2 flex-1 rounded-[2px]", index < Math.round(score) ? tone : "bg-fill-active")} />
        ))}
      </span>
      <span className="text-right text-[12px] tabular-nums text-muted-foreground">
        <span className="sr-only">{name}: </span>
        {score}/10
      </span>
      {full ? (
        note && <span className="col-span-3 text-[13px] leading-snug text-muted-foreground">{note}</span>
      ) : (
        !compact && <span className="truncate text-[12px] text-muted-foreground max-sm:hidden">{note}</span>
      )}
    </div>
  );
  if (full || !note) return row;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="-mx-1.5 cursor-default rounded-md px-1.5 py-0.5 transition-colors hover:bg-fill-subtle">{row}</div>
      </TooltipTrigger>
      <TooltipContent side="top" align="end" className="flex-col items-start gap-0.5">
        <span className="text-[11px] text-muted-foreground">
          {name} · {score}/10 · counts {weight}%
        </span>
        <span>{note}</span>
      </TooltipContent>
    </Tooltip>
  );
}

function Points({ title, tone, items, more = 0, onMore }: { title: string; tone: string; items: string[]; more?: number; onMore?: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="flex items-center gap-1.5 card-title">
        <span className={cn("size-1.5 rounded-full bg-current", tone)} aria-hidden />
        {title}
      </dt>
      <dd>
        <ul className="flex flex-col gap-1.5">
          {items.map((item, index) => (
            <li key={index} className="flex gap-2 text-[13px] leading-snug text-foreground/90">
              <span className={cn("mt-[7px] size-1 shrink-0 rounded-full bg-current", tone)} aria-hidden />
              {item}
            </li>
          ))}
        </ul>
        {more > 0 && (
          <button type="button" onClick={onMore} className="mt-1.5 pl-3 text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            +{more} more
          </button>
        )}
      </dd>
    </div>
  );
}

/** The whole review: every criterion's note, every reason, the interview questions and what it was based on. */
function FullReview({ open, onOpenChange, review, tone, recommendation }: { open: boolean; onOpenChange: (open: boolean) => void; review: Ai; tone: { text: string; fill: string }; recommendation: AiRecommendation }) {
  const level = review.level ?? "entry";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AiStar />
            AI review
            <span className={cn("flex items-center gap-1.5 text-[13px] font-medium", tone.text)}>
              <span className={cn("size-1.5 rounded-full", tone.fill)} />
              {RECOMMENDATION_LABEL[recommendation]}
            </span>
          </DialogTitle>
          <DialogDescription>
            Judged as {ROLE_LEVELS[level].toLowerCase()}
            {review.briefAt ? ", against the role's brief" : ", without a role brief"}
            {review.cvUsed ? ", from their answers and CV" : ", from their answers"}
            {review.reviewedAt ? ` · ${format(new Date(review.reviewedAt), "d MMM yyyy, HH:mm")}` : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex max-h-[70svh] flex-col gap-5 overflow-y-auto [scrollbar-width:thin]">
          <div className="flex items-center gap-4">
            <span className="flex shrink-0 items-baseline gap-0.5">
              <span className={cn("text-4xl font-semibold tracking-tight tabular-nums", tone.text)}>{review.score}</span>
              <span className="text-xs text-muted-foreground">/100</span>
            </span>
            {review.summary && <p className="min-w-0 text-sm leading-snug">{review.summary}</p>}
          </div>
          {review.criteria && (
            <section className="flex flex-col gap-3 border-t border-line pt-4">
              {(Object.keys(CRITERIA) as Criterion[]).map((key) => (
                <CriterionRow key={key} name={CRITERIA[key]} score={review.criteria![key].score} note={review.criteria![key].note} weight={LEVEL_WEIGHTS[level][key]} compact={false} full />
              ))}
            </section>
          )}
          {(review.strengths.length > 0 || review.concerns.length > 0) && (
            <dl className="grid gap-x-6 gap-y-4 border-t border-line pt-4 sm:grid-cols-2">
              {review.strengths.length > 0 && <Points title="For" tone="text-ok" items={review.strengths} />}
              {review.concerns.length > 0 && <Points title="Against" tone="text-warn" items={review.concerns} />}
            </dl>
          )}
          {review.questions.length > 0 && (
            <section className="flex flex-col gap-2 border-t border-line pt-4">
              <h3 className="text-[13px] font-medium">Questions to ask in the interview</h3>
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-snug text-foreground/90">
                {review.questions.map((question, index) => (
                  <li key={index}>{question}</li>
                ))}
              </ol>
            </section>
          )}
          <p className="text-[11px] text-muted-foreground">
            The score is worked out from the five criteria, weighted for the level. {review.model ? `Model: ${review.model.replace(/^@cf\//, "")}.` : ""} AI can be wrong: a second opinion, not a decision.
          </p>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The AI review at the top of an applicant: a second opinion from their
 * answers and CV against the role's brief, run only when someone presses
 * the button (one applicant at a time, so the free allowance is never used
 * up by accident).
 */
export function AiReviewPanel({
  applicationId,
  openingId,
  ai,
  briefUpdatedAt = null,
  cvRead = false,
  compact = false,
}: {
  applicationId: string;
  openingId?: string;
  ai: Ai | null;
  briefUpdatedAt?: string | null;
  cvRead?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState<Ai | null>(ai);
  const [showAll, setShowAll] = useState(false);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await reviewApplicant(applicationId);
      if (!result.ok) return void toast.error(result.error);
      const { review } = result;
      setCurrent({ ...review, reviewedAt: new Date().toISOString(), model: current?.model ?? null, version: 2, briefAt: briefUpdatedAt, cvUsed: cvRead });
      router.refresh();
    });
  }

  const recommendation = current ? (recommendationOf(current) ?? fromScore(current.score)) : null;
  const tone = recommendation ? TONE[recommendation] : null;
  const pad = compact ? "p-4" : "p-5";
  const outdated = !!current && !!briefUpdatedAt && current.briefAt !== briefUpdatedAt;
  const roleLink = openingId ? `/hiring/${openingId}?brief=1` : null;

  return (
    <section aria-label="AI review" aria-live="polite" className={cn("surface-card relative flex flex-col gap-4 overflow-hidden rounded-xl bg-card", pad)}>
      {/* The top edge: one unbroken line in the AI colours, thicker and sweeping while it thinks. */}
      <span
        aria-hidden
        className={cn("absolute inset-x-0 top-0 transition-[height] duration-300", pending ? "ai-line h-[3px]" : "ai-flow h-0.5")}
      />

      <div className="flex items-center gap-3">
        <Title />
        {current && !pending && recommendation && (
          <span className={cn("flex items-center gap-1.5 text-[13px] font-medium", tone!.text)}>
            <span className={cn("size-1.5 rounded-full", tone!.fill)} />
            {RECOMMENDATION_LABEL[recommendation]}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          {current?.level && !pending && <span className="text-[11px] text-muted-foreground max-sm:hidden">as {ROLE_LEVELS[current.level].toLowerCase()} ·</span>}
          {current?.reviewedAt && !pending && <span className="text-[11px] text-muted-foreground">{format(new Date(current.reviewedAt), "d MMM")}</span>}
          {current && !pending && (
            <>
              <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={() => setShowAll(true)} aria-label="Open the full review" title="Full review">
                <Maximize2 />
              </Button>
              <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={run} aria-label="Review again" title="Review again">
                <RotateCw />
              </Button>
            </>
          )}
        </span>
      </div>

      {pending ? (
        <div className="flex flex-col gap-3">
          <Ticks score={null} fill="" thinking />
          <span className="text-[13px] text-muted-foreground">{cvRead ? "Reading their answers and CV against the role…" : "Reading their answers against the role…"}</span>
        </div>
      ) : !current ? (
        <div className="flex flex-col gap-3">
          <Ticks score={null} fill="" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-muted-foreground">
              A score and the reasons for and against, from their answers and CV{briefUpdatedAt ? ", judged against the role's brief" : ""}.
            </span>
            <Button variant="outline" size="sm" onClick={run}>
              <AiStar className="size-3.5" />
              Review
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Ticks score={current.score} fill={tone!.fill} />
          <div className="flex items-center gap-4">
            <span className="flex shrink-0 items-baseline gap-0.5">
              <span className={cn("text-3xl font-semibold tracking-tight tabular-nums", tone!.text)}>{current.score}</span>
              <span className="text-xs text-muted-foreground">/100</span>
            </span>
            {current.summary && <p className={cn("min-w-0 leading-snug", compact ? "text-[13px]" : "text-sm")}>{current.summary}</p>}
          </div>
          {current.criteria && (
            <div className="flex flex-col gap-1.5 border-t border-line pt-4">
              {(Object.keys(CRITERIA) as Criterion[]).map((key) => (
                <CriterionRow
                  key={key}
                  name={CRITERIA[key]}
                  score={current.criteria![key].score}
                  note={current.criteria![key].note}
                  weight={LEVEL_WEIGHTS[current.level ?? "entry"][key]}
                  compact={compact}
                />
              ))}
            </div>
          )}
          {(current.strengths.length > 0 || current.concerns.length > 0) && (
            // The top reasons here; all of them in the full review.
            <dl className="grid gap-x-6 gap-y-4 border-t border-line pt-4 sm:grid-cols-2">
              {current.strengths.length > 0 && <Points title="For" tone="text-ok" items={current.strengths.slice(0, 2)} more={current.strengths.length - 2} onMore={() => setShowAll(true)} />}
              {current.concerns.length > 0 && <Points title="Against" tone="text-warn" items={current.concerns.slice(0, 2)} more={current.concerns.length - 2} onMore={() => setShowAll(true)} />}
            </dl>
          )}
          <FullReview open={showAll} onOpenChange={setShowAll} review={current} tone={tone!} recommendation={recommendation!} />
          {/* The note on what it's based on, and the way into the full review, on one line. */}
          <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3">
            <p className="min-w-0 text-[11px] leading-snug text-muted-foreground">
              {outdated ? (
                <span className="text-warn">Brief changed since: review again · </span>
              ) : current.version >= 2 && !current.briefAt && roleLink ? (
                <>
                  No role brief,{" "}
                  <Link href={roleLink} className="underline underline-offset-2 hover:text-foreground">
                    add one
                  </Link>{" "}
                  ·{" "}
                </>
              ) : current.version < 2 ? (
                <span>Older review: run again · </span>
              ) : null}
              {current.cvUsed || (current.version < 2 && cvRead) ? "From answers and CV" : "From answers only"} · AI can be wrong
            </p>
            {(current.criteria || current.questions.length > 0) && (
              <button type="button" onClick={() => setShowAll(true)} className="group flex shrink-0 items-center gap-0.5 text-[11px] leading-snug text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline">
                Full review
                <ChevronRight className="size-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
