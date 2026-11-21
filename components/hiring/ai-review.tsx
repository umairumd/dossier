"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reviewApplicant } from "@/lib/actions/admin/hiring-ai";
import { RECOMMENDATION_LABEL, type AiRecommendation } from "@/lib/ai/applicant-review";
import { cn } from "@/lib/utils";

type Ai = { score: number; recommendation: string | null; summary: string | null; strengths: string | null; concerns: string | null; reviewedAt: string | null; model: string | null };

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

/**
 * The AI review at the top of an applicant: a second opinion from their
 * answers, run only when someone presses the button (one applicant at a
 * time, so the free allowance is never used up by accident).
 */
export function AiReviewPanel({ applicationId, ai, cvRead = false, compact = false }: { applicationId: string; ai: Ai | null; cvRead?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState<Ai | null>(ai);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await reviewApplicant(applicationId);
      if (!result.ok) return void toast.error(result.error);
      setCurrent({ ...result.review, reviewedAt: new Date().toISOString(), model: current?.model ?? null });
      router.refresh();
    });
  }

  const recommendation = current ? (recommendationOf(current) ?? fromScore(current.score)) : null;
  const tone = recommendation ? TONE[recommendation] : null;
  const pad = compact ? "p-4" : "p-5";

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
          <span className={cn("flex items-center gap-1.5 text-[12.5px] font-medium", tone!.text)}>
            <span className={cn("size-1.5 rounded-full", tone!.fill)} />
            {RECOMMENDATION_LABEL[recommendation]}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          {current?.reviewedAt && !pending && <span className="text-[11px] text-muted-foreground">{format(new Date(current.reviewedAt), "d MMM")}</span>}
          {current && !pending && (
            <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={run} aria-label="Review again" title="Review again">
              <RotateCw />
            </Button>
          )}
        </span>
      </div>

      {pending ? (
        <div className="flex flex-col gap-3">
          <Ticks score={null} fill="" thinking />
          <span className="text-[12.5px] text-muted-foreground">{cvRead ? "Reading their answers and CV against the role…" : "Reading their answers against the role…"}</span>
        </div>
      ) : !current ? (
        <div className="flex flex-col gap-3">
          <Ticks score={null} fill="" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-muted-foreground">A score and the reasons for and against, from their answers and CV.</span>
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
          {(current.strengths || current.concerns) && (
            <dl className="grid gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-2">
              {current.strengths && (
                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-medium tracking-wide text-ok uppercase">For</dt>
                  <dd className="text-[13px] leading-snug text-foreground/90">{current.strengths}</dd>
                </div>
              )}
              {current.concerns && (
                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-medium tracking-wide text-warn uppercase">Against</dt>
                  <dd className="text-[13px] leading-snug text-foreground/90">{current.concerns}</dd>
                </div>
              )}
            </dl>
          )}
          <p className="text-[11px] text-muted-foreground">{cvRead ? "From their answers and CV." : "From their answers only."} AI can be wrong: a second opinion, not a decision.</p>
        </>
      )}
    </section>
  );
}
