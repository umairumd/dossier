"use client";

import { useState } from "react";
import { AiScore } from "@/components/hiring/ai-review";
import { ApplicantAvatar } from "@/components/hiring/applicant-avatar";
import { SalaryValue } from "@/components/hiring/salary-value";
import { STAGE_DOT } from "@/components/hiring/stage-badge";
import { StarButton } from "@/components/hiring/star-button";
import { SegmentedFilter } from "@/components/shared/segmented-filter";
import { appliedAgo } from "@/lib/hiring/format";
import { POSITION_TYPES, STAGES, type Stage } from "@/lib/hiring/schema";
import type { ApplicationRow } from "@/lib/hiring/types";
import { cn } from "@/lib/utils";

const PER_COLUMN = 40;

/**
 * The applicants as a board, one column per stage. Drag a card to another
 * column to move them; click a card to open the quick view.
 */
export function ApplicantsBoard({
  rows,
  onOpen,
  onMove,
  onStar,
  fields,
  glanceQuestions,
}: {
  rows: ApplicationRow[];
  onOpen: (id: string) => void;
  onMove: (id: string, stage: Stage) => void;
  onStar: (id: string, starred: boolean) => void;
  /** What each card shows, by the same keys as the table's columns. */
  fields: Set<string>;
  glanceQuestions: { id: string; label: string }[];
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  // How many cards each column shows; long columns grow on request.
  const [limit, setLimit] = useState<Record<string, number>>({});
  // On a phone one stage shows at a time, chosen from a switcher with counts.
  const [phoneStage, setPhoneStage] = useState<Stage>("applied");

  // The small grey line under the name.
  const meta = (row: ApplicationRow) =>
    [
      fields.has("opening") ? row.openingTitle : null,
      fields.has("role") ? row.appliedRole : null,
      fields.has("position") && row.positionType ? POSITION_TYPES[row.positionType] : null,
      fields.has("applied") ? appliedAgo(row.submittedAt) : null,
    ].filter((value): value is string => !!value);

  // Label and value rows at the bottom of the card; empty answers are left out.
  const details = (row: ApplicationRow) =>
    (
      [
        fields.has("salary") && (row.expectedSalary !== null || row.salaryText)
          ? ["Salary", <SalaryValue key="salary" min={row.expectedSalary} max={row.expectedSalaryMax} raw={row.salaryText} />]
          : null,
        fields.has("start") && row.startWhen ? ["Can start", row.startWhen] : null,
        ...glanceQuestions.map((question) => (fields.has(`g:${question.id}`) && row.glance[question.id] ? [question.label, row.glance[question.id]] : null)),
        fields.has("ai") && row.aiScore !== null ? ["AI score", <AiScore key="ai" score={row.aiScore} />] : null,
        fields.has("rating") && row.rating !== null ? ["Rating", `${row.rating}/10`] : null,
      ] as ([string, React.ReactNode] | null)[]
    ).filter((item): item is [string, React.ReactNode] => item !== null);

  return (
    <div className="flex flex-col gap-3">
      <SegmentedFilter
        label="Stage"
        value={phoneStage}
        onChange={setPhoneStage}
        className="md:hidden"
        options={STAGES.map((stage) => ({
          value: stage.key,
          label: stage.label,
          count: rows.filter((row) => row.stage === stage.key).length,
        }))}
      />
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {STAGES.map((stage) => {
          const cards = rows.filter((row) => row.stage === stage.key);
          const shown = cards.slice(0, limit[stage.key] ?? PER_COLUMN);
          return (
            <section
              key={stage.key}
              aria-label={stage.label}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                setOver(stage.key);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData("text/plain");
                setOver(null);
                setDragging(null);
                const card = rows.find((row) => row.id === id);
                if (card && card.stage !== stage.key) onMove(id, stage.key);
              }}
              className={cn(
                "flex shrink-0 flex-col gap-2 rounded-xl bg-fill-subtle p-2 ring-1 ring-inset transition-colors max-md:w-full md:w-64",
                stage.key !== phoneStage && "max-md:hidden",
                over === stage.key ? "ring-foreground/40" : "ring-transparent",
              )}
            >
              <header className="flex items-center gap-2 px-1.5 pt-1 pb-0.5">
                <span className={cn("size-2 rounded-full", STAGE_DOT[stage.tone])} aria-hidden />
                <span className="text-[13px] font-medium">{stage.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{cards.length}</span>
              </header>
              <ul className="flex min-h-16 flex-col gap-1.5">
                {shown.map((row) => (
                  <li
                    key={row.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", row.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDragging(row.id);
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    className={cn("group relative rounded-lg bg-card ring-1 ring-edge transition-shadow hover:ring-foreground/25", dragging === row.id && "opacity-40")}
                  >
                    <button type="button" onClick={() => onOpen(row.id)} className="flex w-full flex-col gap-1.5 p-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                      <span className="flex min-w-0 items-center gap-2 pr-6">
                        <ApplicantAvatar name={row.fullName} size={28} />
                        <span className="flex min-w-0 flex-col">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {!row.opened && <span className="size-1.5 shrink-0 rounded-full bg-info" title="Not opened yet" />}
                            <span className="truncate text-[13px] font-medium">{row.fullName}</span>
                          </span>
                          {meta(row).length > 0 && <span className="truncate text-[11px] text-muted-foreground">{meta(row).join(" · ")}</span>}
                        </span>
                      </span>
                      {details(row).length > 0 && (
                        <dl className="flex flex-col gap-1 border-t border-line pt-1.5 text-xs">
                          {details(row).map(([label, value]) => (
                            <div key={label} className="flex min-w-0 items-baseline justify-between gap-2">
                              <dt className="max-w-[55%] shrink-0 truncate text-muted-foreground" title={label}>{label}</dt>
                              <dd className="flex min-w-0 justify-end truncate text-right">{value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </button>
                    <span className="absolute top-1.5 right-1.5">
                      <StarButton key={`${row.id}-${row.starred}`} applicationId={row.id} starred={row.starred} onChange={(starred) => onStar(row.id, starred)} className="size-6" />
                    </span>
                  </li>
                ))}
                {cards.length === 0 && <li className="rounded-lg border border-dashed border-edge px-3 py-4 text-center text-xs text-muted-foreground">Drop here</li>}
              </ul>
              {cards.length > shown.length && (
                <button
                  type="button"
                  onClick={() => setLimit((current) => ({ ...current, [stage.key]: shown.length + PER_COLUMN }))}
                  className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-fill-hover hover:text-foreground"
                >
                  Show {Math.min(PER_COLUMN, cards.length - shown.length)} more
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
