"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Link2Off, Mail, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { SegmentedFilter } from "@/components/shared/segmented-filter";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { SystemLogEntry, SystemLogStatus, SystemLogSummary } from "@/lib/system-log/entries";

// Activity > System log: emails, server errors and sign-in link problems in
// one list, newest first. Each line opens to say what it means and to show
// the technical details, so "why didn't they get the email?" has an answer.

type Filter = "all" | "problems" | "email" | "error" | "link";

const PAGE = 40;
const ISO = /^\d{4}-\d{2}-\d{2}T/;

const BADGE: Record<SystemLogStatus, "success" | "danger" | "warning" | "neutral"> = {
  ok: "success",
  problem: "danger",
  held: "warning",
  pending: "neutral",
};

const ICON = { email: Mail, error: TriangleAlert, link: Link2Off };

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="surface-card flex flex-col gap-1 rounded-xl bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("text-xl font-semibold tabular-nums tracking-tight", tone === "bad" && "text-destructive")}>
        {value}
      </span>
    </div>
  );
}

export function SystemLogView({
  entries,
  summary,
  errorsRecorded,
  platformView,
  windowDays,
  timeZone,
}: {
  entries: SystemLogEntry[];
  summary: SystemLogSummary;
  errorsRecorded: boolean;
  platformView: boolean;
  windowDays: number;
  timeZone: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const exact = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
    });

  const counts = useMemo(
    () => ({
      all: entries.length,
      problems: entries.filter((entry) => entry.status === "problem" || entry.status === "held").length,
      email: entries.filter((entry) => entry.kind === "email").length,
      error: entries.filter((entry) => entry.kind === "error").length,
      link: entries.filter((entry) => entry.kind === "link").length,
    }),
    [entries],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === "problems" && entry.status !== "problem" && entry.status !== "held") return false;
      if ((filter === "email" || filter === "error" || filter === "link") && entry.kind !== filter) return false;
      return !needle || entry.search.includes(needle);
    });
  }, [entries, filter, query]);

  const copyDetails = async (entry: SystemLogEntry) => {
    const text = [
      entry.title,
      `${entry.statusLabel} · ${exact(entry.at)}`,
      "",
      ...entry.details.map((detail) => `${detail.label}: ${ISO.test(detail.value) ? exact(detail.value) : detail.value}`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Details copied");
    } catch {
      toast.error("Couldn't copy. Try again.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={platformView ? "grid grid-cols-2 gap-3 lg:grid-cols-4" : "grid grid-cols-2 gap-3"}>
        <Stat label="Emails sent · 24h" value={String(summary.emailsSent)} />
        <Stat
          label="Emails not sent · 24h"
          value={String(summary.emailsNotSent)}
          tone={summary.emailsNotSent > 0 ? "bad" : undefined}
        />
        {platformView ? (
          <>
            <Stat label="Errors · 24h" value={errorsRecorded ? String(summary.errors) : "–"} tone={summary.errors > 0 ? "bad" : undefined} />
            <Stat label="Daily email allowance" value={`${summary.allowanceUsed} of ${summary.allowance}`} />
          </>
        ) : null}
      </div>

      {platformView && !errorsRecorded ? (
        <p className="rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-warn ring-1 ring-inset ring-warn/25">
          Server errors are not being recorded yet. Run the system_events migration in Supabase to turn that on.
        </p>
      ) : null}

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <FilterSearchInput value={query} onChange={setQuery} placeholder="Search by email address, page or message…" />
        </div>
        <SegmentedFilter
          label="Show"
          value={filter}
          onChange={(value) => {
            setFilter(value);
            setShown(PAGE);
          }}
          options={[
            { value: "all", label: "All", count: counts.all },
            { value: "problems", label: "Problems", count: counts.problems },
            { value: "email", label: "Emails", count: counts.email },
            ...(platformView ? [{ value: "error" as const, label: "Errors", count: counts.error }] : []),
            { value: "link", label: "Sign-in links", count: counts.link },
          ]}
        />
      </div>

      <Card>
        <CardTitleHeader title="System log" aside={`Last ${windowDays} days`} />
        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState
              illustration={entries.length === 0 || filter === "problems" ? "submitted" : "search"}
              title={
                entries.length === 0
                  ? "Nothing logged yet"
                  : filter === "problems" && !query.trim()
                    ? "No problems"
                    : "Nothing matches"
              }
              description={
                entries.length === 0
                  ? "Emails, errors and sign-in link problems will appear here."
                  : filter === "problems" && !query.trim()
                    ? `Every email went out and nothing failed in the last ${windowDays} days.`
                    : "Try a different search or filter."
              }
            />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {filtered.slice(0, shown).map((entry) => {
                const Icon = ICON[entry.kind];
                const expanded = open === entry.id;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : entry.id)}
                      className="flex w-full items-center gap-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg",
                          entry.status === "problem"
                            ? "bg-destructive/10 text-destructive"
                            : entry.status === "held"
                              ? "bg-warn/12 text-warn"
                              : "bg-fill-active text-muted-foreground",
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm">{entry.title}</span>
                        <span className="text-xs text-muted-foreground">{when(entry.at)}</span>
                      </span>
                      <Badge variant={BADGE[entry.status]} className="shrink-0">
                        {entry.statusLabel}
                      </Badge>
                      <ChevronDown
                        className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")}
                        aria-hidden
                      />
                    </button>
                    {expanded ? (
                      <div className="mb-3 flex flex-col gap-3 rounded-lg bg-fill-subtle p-4 sm:ml-11">
                        <div className="flex flex-col gap-1">
                          <span className="text-xs font-medium text-muted-foreground">What this means</span>
                          <p className="text-sm leading-relaxed">{entry.explanation}</p>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs font-medium text-muted-foreground">Details</span>
                            <button
                              type="button"
                              onClick={() => copyDetails(entry)}
                              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                            >
                              Copy details
                            </button>
                          </div>
                          <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
                            <dt className="text-muted-foreground">Time</dt>
                            <dd className="font-mono text-xs break-all sm:pt-0.5">{exact(entry.at)}</dd>
                            {entry.details.map((detail) => (
                              <div key={detail.label} className="contents">
                                <dt className="text-muted-foreground">{detail.label}</dt>
                                <dd className="font-mono text-xs break-all select-all sm:pt-0.5">
                                  {ISO.test(detail.value) ? exact(detail.value) : detail.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {filtered.length > shown ? (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={() => setShown((count) => count + PAGE)}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Show {Math.min(PAGE, filtered.length - shown)} more
              </button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
