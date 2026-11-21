"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ChevronDown, ChevronUp, ExternalLink, FileText, Mail, Maximize2, MessageCircle } from "lucide-react";
import { AiReviewPanel } from "@/components/hiring/ai-review";
import { AnswerGroups } from "@/components/hiring/applicant-answers";
import { ApplicantAvatar } from "@/components/hiring/applicant-avatar";
import { NotesPad, QuickStage, RatingPicker } from "@/components/hiring/applicant-controls";
import { SalaryValue } from "@/components/hiring/salary-value";
import { StageSelect } from "@/components/hiring/stage-select";
import { StarButton } from "@/components/hiring/star-button";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { loadApplicant } from "@/lib/actions/admin/hiring";
import { answerGroups } from "@/lib/hiring/answer-groups";
import { cityName, whatsappLink } from "@/lib/hiring/format";
import { POSITION_TYPES, answerText, type Stage } from "@/lib/hiring/schema";
import type { ApplicationDetail } from "@/lib/hiring/types";

/**
 * An applicant in a side panel over the list: read their answers, decide,
 * and move to the next one with J and K (or the arrows) without losing your
 * place. The full page is one click away.
 */
export function ApplicantQuickView({
  id,
  ids,
  onOpenChange,
  onMove,
  onStage,
  onStar,
}: {
  /** The applicant shown; null when closed. */
  id: string | null;
  /** The list as shown, for previous and next. */
  ids: string[];
  onOpenChange: (id: string | null) => void;
  onMove: (id: string) => void;
  onStage: (id: string, stage: Stage) => void;
  onStar: (id: string, starred: boolean) => void;
}) {
  // Loaded applicants by id, so going back to one is instant.
  const [cache, setCache] = useState<Record<string, ApplicationDetail | "missing">>({});
  const app = id ? cache[id] : undefined;
  const at = id ? ids.indexOf(id) : -1;
  const previous = at > 0 ? ids[at - 1] : null;
  const next = at >= 0 && at < ids.length - 1 ? ids[at + 1] : null;

  useEffect(() => {
    if (!id || cache[id]) return;
    let live = true;
    loadApplicant(id).then((result) => {
      if (live) setCache((current) => ({ ...current, [id]: result.ok ? result.app : "missing" }));
    });
    return () => {
      live = false;
    };
  }, [id, cache]);

  // Warm the next one, so moving down the list doesn't wait.
  useEffect(() => {
    if (!next || cache[next]) return;
    loadApplicant(next).then((result) => {
      if (result.ok) setCache((current) => (current[next] ? current : { ...current, [next]: result.app }));
    });
  }, [next, cache]);

  useEffect(() => {
    if (!id) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if ((event.key === "j" || event.key === "ArrowDown") && next) {
        event.preventDefault();
        onMove(next);
      }
      if ((event.key === "k" || event.key === "ArrowUp") && previous) {
        event.preventDefault();
        onMove(previous);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, next, previous, onMove]);

  function patch(change: Partial<ApplicationDetail>) {
    if (!id || !app || app === "missing") return;
    setCache((current) => ({ ...current, [id]: { ...app, ...change } }));
  }

  return (
    <Sheet open={id !== null} onOpenChange={(open) => !open && onOpenChange(null)}>
      <SheetContent side="right" className="w-full gap-0 p-0 data-[side=right]:sm:max-w-2xl">
        <div className="flex items-center gap-1 border-b border-line px-4 py-2.5 pr-12">
          <Button variant="ghost" size="icon" className="size-8" disabled={!previous} onClick={() => previous && onMove(previous)} aria-label="Previous applicant" title="Previous (K)">
            <ChevronUp />
          </Button>
          <Button variant="ghost" size="icon" className="size-8" disabled={!next} onClick={() => next && onMove(next)} aria-label="Next applicant" title="Next (J)">
            <ChevronDown />
          </Button>
          <span className="ml-1 text-xs text-muted-foreground tabular-nums">{at >= 0 ? `${at + 1} of ${ids.length}` : ""}</span>
          {id && (
            <Button variant="ghost" size="sm" className="ml-auto" asChild>
              <Link href={`/hiring/applicants/${id}`}>
                <Maximize2 data-icon="inline-start" />
                Open full page
              </Link>
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          {!app ? (
            <QuickViewSkeleton />
          ) : app === "missing" ? (
            <div className="p-6">
              <SheetTitle className="text-base">Applicant not found</SheetTitle>
              <SheetDescription>They may have been deleted.</SheetDescription>
            </div>
          ) : (
            <QuickViewBody
              key={app.id}
              app={app}
              onStage={(stage) => {
                patch({ stage });
                onStage(app.id, stage);
              }}
              onStar={(starred) => {
                patch({ starred });
                onStar(app.id, starred);
              }}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function QuickViewBody({ app, onStage, onStar }: { app: ApplicationDetail; onStage: (stage: Stage) => void; onStar: (starred: boolean) => void }) {
  const { groups, cvLink } = answerGroups(app);
  const whatsapp = whatsappLink(app.phone);
  const salaryRaw = answerText(app.answers.expected_salary) || null;
  const hasSalary = app.expectedSalary !== null || app.expectedSalaryMax !== null || !!salaryRaw?.trim();
  const subtitle = [app.appliedRole && app.appliedRole !== app.openingTitle ? app.appliedRole : app.openingTitle, app.positionType ? POSITION_TYPES[app.positionType] : null, cityName(app.city)]
    .filter(Boolean)
    .join(" · ");
  const facts = (
    [
      ["Expected salary", hasSalary ? <SalaryValue key="salary" min={app.expectedSalary} max={app.expectedSalaryMax} raw={salaryRaw} prefix /> : null],
      ["Can start", app.startWhen],
      ["Source", app.channel],
      ["Applied", format(new Date(app.submittedAt), "d MMM yyyy")],
    ] as [string, React.ReactNode][]
  ).filter(([, value]) => value);

  return (
    <div className="flex flex-col gap-6 p-6">
      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <ApplicantAvatar name={app.fullName} size={44} />
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-1">
              <SheetTitle className="truncate text-xl font-semibold tracking-tight">{app.fullName}</SheetTitle>
              <StarButton applicationId={app.id} starred={app.starred} onChange={onStar} />
            </div>
            <SheetDescription className="truncate text-[13px]">{subtitle}</SheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
          {app.email && (
            <a href={`mailto:${app.email}`} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
              <Mail className="size-3.5" aria-hidden />
              {app.email}
            </a>
          )}
          {app.phone && (
            <a href={whatsapp ?? `tel:${app.phone}`} target={whatsapp ? "_blank" : undefined} rel="noopener noreferrer" className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
              <MessageCircle className="size-3.5" aria-hidden />
              {app.phone}
            </a>
          )}
          {cvLink && (
            <a href={cvLink} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1.5 font-medium underline-offset-4 hover:underline">
              <FileText className="size-3.5" aria-hidden />
              {app.fromImport ? "CV in Drive" : "CV"}
              <ExternalLink className="size-3 text-muted-foreground" aria-hidden />
            </a>
          )}
        </div>
        {facts.length > 0 && (
          <dl className="grid gap-px overflow-hidden rounded-xl bg-edge ring-1 ring-edge" style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>
            {facts.map(([label, value]) => (
              <div key={label} className="flex min-w-0 flex-col gap-0.5 bg-card px-3 py-2.5">
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className="flex min-w-0 truncate text-[13px] font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>

      <div className="flex flex-col gap-3 rounded-xl bg-fill-subtle p-3">
        <div className="flex flex-wrap items-center gap-2">
          <StageSelect key={app.stage} applicationId={app.id} stage={app.stage} onChanged={onStage} className="h-7 w-auto" />
          <QuickStage applicationId={app.id} stage={app.stage} onChanged={onStage} />
        </div>
        <RatingPicker key={app.id} applicationId={app.id} rating={app.rating} />
      </div>

      <AiReviewPanel key={app.ai?.reviewedAt ?? "none"} applicationId={app.id} openingId={app.openingId} ai={app.ai} briefUpdatedAt={app.briefUpdatedAt} cvRead={app.cv.status === "ok"} compact />

      <AnswerGroups groups={groups} answers={app.answers} compact />

      <section className="flex flex-col gap-2 border-t border-line pt-5">
        <h2 className="text-sm font-semibold">Notes</h2>
        <NotesPad applicationId={app.id} notes={app.notes} />
      </section>
    </div>
  );
}

function QuickViewSkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6" aria-busy>
      <SheetTitle className="sr-only">Loading applicant</SheetTitle>
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3.5 w-32" />
        </div>
      </div>
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-20 w-full rounded-xl" />
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}
