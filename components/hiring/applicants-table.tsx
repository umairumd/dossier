"use client";

import { PositionBadge } from "@/components/hiring/position-badge";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { HoverCard } from "radix-ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Archive, ArchiveRestore, ArrowDownUp, CalendarDays, Download, ExternalLink, Columns3, Eye, Loader2, MoreHorizontal, PanelRightOpen, Rows3, SlidersHorizontal, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { undoToast } from "@/components/shared/undo-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AiScore } from "@/components/hiring/ai-review";
import { ApplicantAvatar } from "@/components/hiring/applicant-avatar";
import { ApplicantsBoard } from "@/components/hiring/applicants-board";
import { useStored } from "@/components/hiring/use-stored";
import { ApplicantQuickView } from "@/components/hiring/applicant-quick-view";
import { StageBadge } from "@/components/hiring/stage-badge";
import { StageSelect } from "@/components/hiring/stage-select";
import { StarButton } from "@/components/hiring/star-button";
import { appliedAgo } from "@/lib/hiring/format";
import { SalaryValue } from "@/components/hiring/salary-value";
import { cn } from "@/lib/utils";
import { archiveApplications, deleteApplications, exportApplications, loadApplications, markOpened, setStage, starApplications } from "@/lib/actions/admin/hiring";
import { POSITION_TYPES, STAGES, type PositionType, type Stage } from "@/lib/hiring/schema";
import type { ApplicationRow } from "@/lib/hiring/types";

type SortKey = "newest" | "oldest" | "rating" | "salary" | "ai";
export type RangeKey = "all" | "7" | "30" | "90" | "365" | "custom";

const RANGES: Record<RangeKey, string> = {
  all: "Any time",
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 3 months",
  "365": "Last 12 months",
  custom: "Custom dates",
};
const RANGE_DAYS: Record<RangeKey, number | null> = { all: null, "7": 7, "30": 30, "90": 90, "365": 365, custom: null };

const SORTS: Record<SortKey, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  rating: "Rating, high to low",
  salary: "Salary, low to high",
  ai: "AI score, high to low",
};

/** Saves a CSV the server built. */
export function downloadCsv(csv: string, filename: string) {
  // The BOM makes Excel read Urdu names and dashes correctly.
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Column = { key: string; label: string; weight: number; min: number; align?: "right"; title?: string };

export function ApplicantsTable({
  initial,
  glanceQuestions,
  openingId,
  initialRange,
}: {
  /** The first page; older applications load in the background. */
  initial: { rows: ApplicationRow[]; hasMore: boolean; failed?: boolean };
  glanceQuestions: { id: string; label: string }[];
  /** Null on All applicants: a Role column and filter replace the glance columns. */
  openingId: string | null;
  /** The applied-date window the first page was loaded for. */
  initialRange: RangeKey;
}) {
  // Read once when the list opens, so "last 7 days" doesn't shift while filtering.
  const [now] = useState(() => Date.now());
  const router = useRouter();
  const [rows, setRows] = useState<ApplicationRow[]>(initial.rows);
  const [stage, setStageFilter] = useState<"all" | "starred" | "archived" | Stage>("all");
  const [search, setSearch] = useState("");
  const [range, setRange] = useState<RangeKey>(initialRange);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [position, setPosition] = useState<"any" | PositionType>("any");
  const [opening, setOpening] = useState<string>("any");
  const [role, setRole] = useState<string>("any");
  const [campaign, setCampaign] = useState<string>("any");
  const [sort, setSort] = useState<SortKey>("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [quick, setQuickId] = useState<string | null>(null);
  const [view, setView] = useStored("hiring:view", "table");
  const [hiddenText, setHiddenText] = useStored(`hiring:columns:${openingId ?? "all"}`, "");
  const hidden = useMemo(() => new Set(hiddenText.split(",").filter(Boolean)), [hiddenText]);
  // What board cards show, chosen like table columns and kept per role.
  const [cardText, setCardText] = useStored(`hiring:card:${openingId ?? "all"}`, openingId ? "applied,salary,rating" : "opening,applied,salary,rating");
  const cardFields = useMemo(() => new Set(cardText.split(",").filter(Boolean)), [cardText]);
  const [pending, startTransition] = useTransition();

  // The applied-date window, as times. Custom dates are whole days in the viewer's time zone.
  const { since, until } = useMemo(() => {
    if (range === "custom") {
      return {
        since: from ? new Date(`${from}T00:00:00`).getTime() : null,
        until: to ? new Date(`${to}T00:00:00`).getTime() + 86400000 : null,
      };
    }
    const days = RANGE_DAYS[range];
    return { since: days ? now - days * 86400000 : null, until: null };
  }, [range, from, to, now]);

  // Background loading: everything from `floor` onwards (null: everything) is wanted.
  // The first page came from the server; older pages follow until the window is full.
  const firstFloor = RANGE_DAYS[initialRange] ? now - RANGE_DAYS[initialRange]! * 86400000 : null;
  const [loaded, setLoaded] = useState<{ floor: number | null; done: boolean }>({ floor: firstFloor, done: !initial.hasMore });
  const wider = loaded.floor !== null && (since === null || since < loaded.floor);
  const target = wider ? since : loaded.floor;
  const loading = wider || !loaded.done;
  const loadingRef = useRef(false);

  useEffect(() => {
    if (!loading || loadingRef.current) return;
    loadingRef.current = true;
    const oldest = rows.length ? rows[rows.length - 1].submittedAt : null;
    loadApplications(openingId, oldest, target === null ? null : new Date(target).toISOString()).then((result) => {
      loadingRef.current = false;
      if (!result.ok) {
        setLoaded({ floor: target, done: true });
        return void toast.error(result.error);
      }
      setRows((current) => {
        const seen = new Set(current.map((row) => row.id));
        return [...current, ...result.rows.filter((row) => !seen.has(row.id))];
      });
      setLoaded({ floor: target, done: !result.hasMore });
    });
  }, [loading, rows, openingId, target]);

  const openings = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) map.set(row.openingId, row.openingTitle);
    return [...map].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  // Everything but the stage filter, so the stage counts match what is shown.
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (term && ![row.fullName, row.email, row.phone, row.city, row.openingTitle, row.appliedRole].some((value) => value?.toLowerCase().includes(term))) return false;
      if (since !== null && Date.parse(row.submittedAt) < since) return false;
      if (until !== null && Date.parse(row.submittedAt) >= until) return false;
      if (position !== "any" && row.positionType !== position) return false;
      if (opening !== "any" && row.openingId !== opening) return false;
      if (role !== "any" && row.appliedRole !== role) return false;
      if (campaign !== "any" && row.campaign !== campaign) return false;
      return true;
    });
  }, [rows, search, since, until, position, opening, role, campaign]);

  const counts = useMemo(() => {
    const tally = Object.fromEntries(STAGES.map((item) => [item.key, 0])) as Record<Stage, number>;
    let archived = 0;
    let starred = 0;
    for (const row of filtered) {
      if (row.archived) archived += 1;
      else {
        tally[row.stage] += 1;
        if (row.starred) starred += 1;
      }
    }
    return { ...tally, archived, starred, all: filtered.length - archived };
  }, [filtered]);

  const shown = useMemo(() => {
    const list = filtered.filter((row) =>
      stage === "archived" ? row.archived : !row.archived && (stage === "all" || (stage === "starred" ? row.starred : row.stage === stage)),
    );
    const by = (value: (row: ApplicationRow) => number | null, ascending: boolean) => (a: ApplicationRow, b: ApplicationRow) => {
      const x = value(a);
      const y = value(b);
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return ascending ? x - y : y - x;
    };
    if (sort === "oldest") list.reverse();
    if (sort === "rating") list.sort(by((row) => row.rating, false));
    if (sort === "salary") list.sort(by((row) => row.expectedSalary, true));
    if (sort === "ai") list.sort(by((row) => row.aiScore, false));
    return list;
  }, [filtered, stage, sort]);

  const allShownSelected = shown.length > 0 && shown.every((row) => selected.has(row.id));
  const showOpening = openingId === null && openings.length > 1;
  const rolesUsed = useMemo(() => [...new Set(rows.map((row) => row.appliedRole).filter(Boolean))].sort() as string[], [rows]);
  const showRole = rolesUsed.length > 1;
  const positionsUsed = useMemo(() => [...new Set(rows.map((row) => row.positionType).filter(Boolean))] as PositionType[], [rows]);
  const showPosition = positionsUsed.length > 1;
  const campaignsUsed = useMemo(() => [...new Set(rows.map((row) => row.campaign).filter(Boolean))].sort() as string[], [rows]);
  const activeFilters = [opening !== "any", role !== "any", position !== "any", campaign !== "any", range !== initialRange, search.trim() !== ""].filter(Boolean).length;

  // Every column has a share of the width and a minimum, so spacing stays even at any width.
  const allColumns: Column[] = [
    { key: "star", label: "", weight: 0.35, min: 40 },
    { key: "applicant", label: "Applicant", weight: 2.2, min: 220 },
    ...(showOpening ? [{ key: "opening", label: "Role", weight: 1.5, min: 150 }] : []),
    ...(showRole ? [{ key: "role", label: "Applied for", weight: 1.4, min: 140 }] : []),
    ...(showPosition ? [{ key: "position", label: "Position", weight: 1, min: 104 }] : []),
    { key: "salary", label: "Salary / month", weight: 1.3, min: 140 },
    { key: "start", label: "Can start", weight: 1.1, min: 120 },
    ...glanceQuestions.map((question) => ({ key: `g:${question.id}`, label: question.label, weight: 1.3, min: 140, title: question.label })),
    ...(rows.some((row) => row.aiScore !== null) ? [{ key: "ai", label: "AI score", weight: 0.8, min: 84 }] : []),
    { key: "rating", label: "Rating", weight: 0.8, min: 80 },
    { key: "stage", label: "Stage", weight: 1.1, min: 136 },
    { key: "applied", label: "Applied", weight: 0.9, min: 96 },
  ];
  // The star and the name always show; the rest can be hidden from the Columns menu.
  const columns = allColumns.filter((column) => column.key === "star" || column.key === "applicant" || !hidden.has(column.key));
  const optional = allColumns.filter((column) => column.key !== "star" && column.key !== "applicant");

  function toggleCardField(key: string, show: boolean) {
    const next = new Set(cardFields);
    if (show) next.add(key);
    else next.delete(key);
    setCardText([...next].join(",") || "none");
  }

  function markAllOpened() {
    startTransition(async () => {
      const result = await markOpened("all", openingId);
      if (!result.ok) return void toast.error(result.error);
      setRows((current) => current.map((row) => ({ ...row, opened: true })));
      toast.success(result.changed ? `Marked ${result.changed} as opened.` : "Everyone is already opened.");
    });
  }

  function markSelectedOpened() {
    const list = [...selected];
    startTransition(async () => {
      const result = await markOpened(list);
      if (!result.ok) return void toast.error(result.error);
      patchRows(list, { opened: true });
      setSelected(new Set());
    });
  }

  function toggleColumn(key: string, show: boolean) {
    const next = new Set(hidden);
    if (show) next.delete(key);
    else next.add(key);
    setHiddenText([...next].join(","));
  }

  function setQuick(id: string | null) {
    setQuickId(id);
    // Opening them clears the "not opened" dot, here as on the server.
    if (id) patchRows([id], { opened: true });
  }

  function moveOne(id: string, to: Stage) {
    const before = rows.find((row) => row.id === id)?.stage;
    patchRows([id], { stage: to });
    startTransition(async () => {
      const result = await setStage([id], to);
      if (!result.ok) {
        if (before) patchRows([id], { stage: before });
        return void toast.error(result.error);
      }
    });
  }
  // The checkbox and row-menu columns stay narrow; the rest share what's left by weight.
  const edgeShare = 3.5;
  const totalWeight = columns.reduce((sum, column) => sum + column.weight, 0);
  const minWidth = columns.reduce((sum, column) => sum + column.min, 96);

  function patchRows(list: string[], change: Partial<ApplicationRow> | null) {
    const set = new Set(list);
    setRows((current) => (change === null ? current.filter((row) => !set.has(row.id)) : current.map((row) => (set.has(row.id) ? { ...row, ...change } : row))));
  }

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(on: boolean) {
    setSelected(on ? new Set(shown.map((row) => row.id)) : new Set());
  }

  function move(to: Stage) {
    const list = [...selected];
    startTransition(async () => {
      const result = await setStage(list, to);
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.changed === 1 ? "Moved 1 applicant." : `Moved ${result.changed} applicants.`);
      patchRows(list, { stage: to });
      setSelected(new Set());
      router.refresh();
    });
  }

  function star(list: string[]) {
    // All already starred: take the stars off; otherwise star them all.
    const next = !list.every((id) => rows.find((row) => row.id === id)?.starred);
    startTransition(async () => {
      const result = await starApplications(list, next);
      if (!result.ok) return void toast.error(result.error);
      patchRows(list, { starred: next });
      setSelected(new Set());
    });
  }

  function archive(list: string[], archived: boolean) {
    startTransition(async () => {
      const result = await archiveApplications(list, archived);
      if (!result.ok) return void toast.error(result.error);
      undoToast(
        archived ? (result.changed === 1 ? "Archived 1 applicant." : `Archived ${result.changed} applicants.`) : "Brought back from the archive.",
        async () => {
          const back = await archiveApplications(list, !archived);
          if (back.ok) {
            patchRows(list, { archived: !archived });
            router.refresh();
          }
          return back;
        },
      );
      patchRows(list, { archived });
      setSelected(new Set());
      router.refresh();
    });
  }

  function remove() {
    const list = confirmDelete ?? [];
    startTransition(async () => {
      const result = await deleteApplications(list);
      setConfirmDelete(null);
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.deleted === 1 ? "Deleted 1 applicant." : `Deleted ${result.deleted} applicants.`);
      patchRows(list, null);
      setSelected(new Set());
      router.refresh();
    });
  }

  function exportAll() {
    startTransition(async () => {
      const result = await exportApplications(openingId);
      if (!result.ok) return void toast.error(result.error);
      downloadCsv(result.csv, result.filename);
    });
  }

  function clearFilters() {
    setOpening("any");
    setRole("any");
    setPosition("any");
    setCampaign("any");
    setRange(initialRange);
    setSearch("");
  }

  if (initial.failed && rows.length === 0) {
    return (
      <EmptyState
        illustration="search"
        title="Couldn't load applicants"
        description="Something went wrong reading the list. If a new migration was added, run it in Supabase, then try again."
        action={
          <Button variant="outline" onClick={() => router.refresh()}>
            Try again
          </Button>
        }
      />
    );
  }

  if (rows.length === 0 && !loading) {
    return (
      <EmptyState
        illustration="search"
        title={initialRange === "all" ? "No applicants yet" : `No applicants in the ${RANGES[range].toLowerCase()}`}
        description={openingId ? "Applications appear here once the form is live, or after you import a sheet." : "Choose a longer time range to see older applicants."}
        action={
          range !== "all" ? (
            <Button variant="outline" onClick={() => setRange("all")}>
              Show any time
            </Button>
          ) : undefined
        }
      />
    );
  }

  const board = view === "board";
  const tabs = [
    { key: "all" as const, label: "All", count: counts.all },
    { key: "starred" as const, label: "Starred", count: counts.starred },
    // On the board, the stages are its columns.
    ...(board ? [] : STAGES.map((item) => ({ key: item.key, label: item.label, count: counts[item.key] }))),
    ...(counts.archived > 0 || stage === "archived" ? [{ key: "archived" as const, label: "Archived", count: counts.archived }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Stage" className="-mb-1 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-edge [scrollbar-width:none]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={stage === tab.key}
            onClick={() => setStageFilter(tab.key)}
            className={cn("tab-underline", tab.key === "archived" && "ml-auto")}
          >
            {tab.label}
            <span className={cn("tabular-nums", tab.count === 0 && "opacity-50")}>{tab.count}</span>
          </button>
        ))}
      </div>

      <ListToolbar active={activeFilters} className="flex flex-wrap items-center gap-2">
        <div className="w-full min-w-0 sm:w-60">
          <FilterSearchInput value={search} onChange={setSearch} placeholder="Search applicants" />
        </div>
        <Select value={range} onValueChange={(value) => setRange(value as RangeKey)}>
          <SelectTrigger className="w-auto min-w-36" aria-label="Applied">
            <CalendarDays data-icon="inline-start" className="text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(RANGES) as RangeKey[]).map((key) => (
              <SelectItem key={key} value={key}>
                {RANGES[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {range === "custom" && (
          <div className="flex items-center gap-1.5">
            <Input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} aria-label="From" className="w-38" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} aria-label="To" className="w-38" />
          </div>
        )}
        {showOpening && (
          <InlineFilter value={opening} onChange={setOpening} all="All roles" options={openings.map(([id, title]) => [id, title])} label="Role" />
        )}
        {showRole && <InlineFilter value={role} onChange={setRole} all="Applied for: any" options={rolesUsed.map((value) => [value, value])} label="Applied for" />}
        {showPosition && (
          <InlineFilter
            value={position}
            onChange={(value) => setPosition(value as "any" | PositionType)}
            all="All positions"
            options={positionsUsed.map((value) => [value, POSITION_TYPES[value]])}
            label="Position"
          />
        )}
        {campaignsUsed.length > 0 && (
          <InlineFilter value={campaign} onChange={setCampaign} all="All campaigns" options={campaignsUsed.map((value) => [value, value])} label="Campaign" />
        )}
        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <div role="radiogroup" aria-label="View" className="flex rounded-lg bg-fill-hover p-0.5 ring-1 ring-inset ring-edge">
            {(["table", "board"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={view === option}
                aria-label={option === "table" ? "Table" : "Board"}
                title={option === "table" ? "Table" : "Board"}
                onClick={() => {
                  setView(option);
                  if (option === "board" && stage !== "all" && stage !== "starred" && stage !== "archived") setStageFilter("all");
                }}
                className={cn("flex size-7 items-center justify-center rounded-md transition-colors", view === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {option === "table" ? <Rows3 className="size-4" /> : <Columns3 className="size-4" />}
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={board ? "What cards show" : "Columns"} title={board ? "What cards show" : "Columns"}>
                <SlidersHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{board ? "Cards show" : "Columns"}</DropdownMenuLabel>
              {optional
                .filter((column) => !board || column.key !== "stage")
                .map((column) => {
                  const on = board ? cardFields.has(column.key) : !hidden.has(column.key);
                  return (
                    <DropdownMenuCheckboxItem
                      key={column.key}
                      checked={on}
                      onCheckedChange={(checked) => (board ? toggleCardField(column.key, checked === true) : toggleColumn(column.key, checked === true))}
                      onSelect={(event) => event.preventDefault()}
                    >
                      <span className="truncate">{column.label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })}
              {!board && hidden.size > 0 && (
                <DropdownMenuItem onSelect={() => setHiddenText("")}>Show all columns</DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={markAllOpened} disabled={!rows.some((row) => !row.opened)}>
                <Eye />
                Mark all as opened
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Select value={sort} onValueChange={(value) => setSort(value as SortKey)}>
            <SelectTrigger className="w-auto min-w-40" aria-label="Sort">
              <ArrowDownUp data-icon="inline-start" className="text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SORTS) as SortKey[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {SORTS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={exportAll} disabled={pending} aria-label="Export CSV" title="Export CSV">
            <Download />
          </Button>
        </div>
      </ListToolbar>

      {selected.size > 0 && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-xl bg-primary py-2 pr-2 pl-4 text-primary-foreground shadow-(--panel-shadow)">
          <span className="text-sm font-medium">{selected.size === 1 ? "1 applicant selected" : `${selected.size} applicants selected`}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Select onValueChange={(value) => move(value as Stage)} disabled={pending}>
              <SelectTrigger className="h-8 w-40 border-white/20 bg-white/10 text-primary-foreground" aria-label="Move to stage">
                <SelectValue placeholder="Move to stage" />
              </SelectTrigger>
              <SelectContent>
                {STAGES.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {[...selected].some((id) => !rows.find((row) => row.id === id)?.opened) && (
              <Button size="sm" variant="ghost" className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground" onClick={markSelectedOpened} disabled={pending}>
                <Eye data-icon="inline-start" />
                Mark opened
              </Button>
            )}
            <Button size="sm" variant="ghost" className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground" onClick={() => star([...selected])} disabled={pending}>
              <Star data-icon="inline-start" />
              {[...selected].every((id) => rows.find((row) => row.id === id)?.starred) ? "Unstar" : "Star"}
            </Button>
            <Button size="sm" variant="ghost" className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground" onClick={() => archive([...selected], stage !== "archived")} disabled={pending}>
              {stage === "archived" ? <ArchiveRestore data-icon="inline-start" /> : <Archive data-icon="inline-start" />}
              {stage === "archived" ? "Bring back" : "Archive"}
            </Button>
            <Button size="sm" variant="ghost" className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground" onClick={() => setConfirmDelete([...selected])} disabled={pending}>
              <Trash2 data-icon="inline-start" />
              Delete
            </Button>
            <Button size="sm" variant="ghost" className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground" onClick={() => setSelected(new Set())} aria-label="Clear selection">
              <X />
            </Button>
          </div>
        </div>
      )}

      {board ? (
        <ApplicantsBoard
          rows={filtered.filter((row) => (stage === "archived" ? row.archived : !row.archived && (stage !== "starred" || row.starred)))}
          onOpen={setQuick}
          onMove={moveOne}
          onStar={(id, starred) => patchRows([id], { starred })}
          fields={cardFields}
          glanceQuestions={glanceQuestions}
        />
      ) : (
      <>
      {/* Phone: one card per applicant (name, role, stage, when), the table's
          columns are for wide screens. The same selection, star, stage and
          menu as the table. */}
      <ul className="surface-card divide-y divide-line rounded-xl bg-card md:hidden">
        {shown.map((row) => (
          <li key={row.id} className={cn("group relative flex items-start gap-3 px-3 py-3", selected.has(row.id) && "bg-fill-subtle", row.archived && "text-muted-foreground")}>
            <Checkbox className="relative z-10 mt-1" checked={selected.has(row.id)} onCheckedChange={(checked) => toggle(row.id, checked === true)} aria-label={`Select ${row.fullName}`} />
            <ApplicantAvatar name={row.fullName} size={32} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex min-w-0 items-center gap-1.5">
                {!row.opened && <span className="size-1.5 shrink-0 rounded-full bg-info" aria-label="Not opened yet" />}
                <Link href={`/hiring/applicants/${row.id}`} onClick={() => patchRows([row.id], { opened: true })} className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
                  {row.fullName}
                </Link>
                {row.repeats > 0 && <RepeatBadge row={row} />}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {[row.appliedRole ?? row.openingTitle, row.city].filter(Boolean).join(" · ")}
              </span>
              <span className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">
                <StageSelect
                  applicationId={row.id}
                  stage={row.stage}
                  onChanged={(next) => patchRows([row.id], { stage: next })}
                  className="-ml-2 h-7 w-auto max-w-full min-w-0 gap-1.5 border-transparent bg-transparent px-2 hover:bg-fill-hover dark:bg-transparent"
                />
                <span title={format(new Date(row.submittedAt), "d MMM yyyy, HH:mm")}>{appliedAgo(row.submittedAt)}</span>
                {row.aiScore !== null && <span>AI <AiScore score={row.aiScore} /></span>}
              </span>
            </div>
            <span className="relative z-10 -mr-1 flex shrink-0 items-center">
              <StarButton key={`${row.id}-${row.starred}-m`} applicationId={row.id} starred={row.starred} onChange={(starred) => patchRows([row.id], { starred })} />
              <RowMenu row={row} onQuick={() => setQuick(row.id)} onArchive={() => archive([row.id], !row.archived)} onDelete={() => setConfirmDelete([row.id])} disabled={pending} />
            </span>
          </li>
        ))}
        {shown.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted-foreground">{loading ? "Loading…" : "No applicants match these filters."}</li>}
      </ul>
      <div className="surface-card overflow-x-auto rounded-xl bg-card max-md:hidden">
        <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth }}>
          <colgroup>
            <col style={{ width: `${edgeShare}%` }} />
            {columns.map((column) => (
              <col key={column.key} style={{ width: `${(((100 - edgeShare * 2) * column.weight) / totalWeight).toFixed(3)}%` }} />
            ))}
            <col style={{ width: `${edgeShare}%` }} />
          </colgroup>
          <thead>
            <tr className="border-b border-edge text-left text-xs text-muted-foreground">
              <th className="py-3 pr-1 pl-4 font-normal">
                <Checkbox checked={allShownSelected} onCheckedChange={(checked) => toggleAll(checked === true)} aria-label="Select all shown" />
              </th>
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={cn("truncate py-3 font-normal", column.key === "star" ? "pr-0 pl-1" : "px-4", column.align === "right" && "text-right")}
                  title={column.title}
                >
                  {column.key === "star" ? <Star className="ml-1.5 size-3.5" aria-label="Starred" /> : column.label}
                </th>
              ))}
              <th className="py-3 pr-3 font-normal">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((row) => {
              return (
                <tr key={row.id} className={cn("group relative transition-colors", selected.has(row.id) ? "bg-fill-subtle" : "hover:bg-fill-subtle", row.archived && "text-muted-foreground")}>
                  <td className="relative z-10 py-2.5 pr-1 pl-4">
                    <Checkbox checked={selected.has(row.id)} onCheckedChange={(checked) => toggle(row.id, checked === true)} aria-label={`Select ${row.fullName}`} />
                  </td>
                  {columns.map((column) => {
                    const cell = "px-4 py-3";
                    switch (column.key) {
                      case "star":
                        return (
                          <td key={column.key} className="py-2 pr-0 pl-1">
                            <StarButton key={`${row.id}-${row.starred}`} applicationId={row.id} starred={row.starred} onChange={(starred) => patchRows([row.id], { starred })} />
                          </td>
                        );
                      case "applicant":
                        return (
                          <td key={column.key} className={cell}>
                            <div className="flex min-w-0 items-center gap-2.5">
                              <ApplicantAvatar name={row.fullName} size={28} />
                              {!row.opened && <span className="-ml-1 size-1.5 shrink-0 rounded-full bg-info" title="Nobody has opened this applicant yet" aria-label="Not opened yet" />}
                              <Link href={`/hiring/applicants/${row.id}`} onClick={() => patchRows([row.id], { opened: true })} className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
                                {row.fullName}
                              </Link>
                              {row.repeats > 0 && <RepeatBadge row={row} />}
                              <button
                                type="button"
                                onClick={() => setQuick(row.id)}
                                className="relative z-10 ml-auto flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-fill-hover hover:text-foreground focus-visible:opacity-100"
                                aria-label={`Quick view of ${row.fullName}`}
                                title="Quick view"
                              >
                                <PanelRightOpen className="size-4" />
                              </button>
                            </div>
                          </td>
                        );
                      case "opening":
                        return (
                          <td key={column.key} className={cn(cell, "truncate text-muted-foreground")} title={row.openingTitle}>
                            {row.openingTitle}
                          </td>
                        );
                      case "role":
                        return (
                          <td key={column.key} className={cn(cell, "truncate")} title={row.appliedRole ?? undefined}>
                            {row.appliedRole ?? <Empty />}
                          </td>
                        );
                      case "position":
                        return (
                          <td key={column.key} className={cn(cell, "truncate text-muted-foreground")}>
                            {row.positionType ? <PositionBadge position={row.positionType} /> : <Empty />}
                          </td>
                        );
                      case "salary":
                        return (
                          <td key={column.key} className={cn(cell, "max-w-0")}>
                            <SalaryValue min={row.expectedSalary} max={row.expectedSalaryMax} raw={row.salaryText} />
                          </td>
                        );
                      case "start":
                        return (
                          <td key={column.key} className={cn(cell, "truncate text-muted-foreground")} title={row.startWhen ?? undefined}>
                            {row.startWhen ?? <Empty />}
                          </td>
                        );
                      case "ai":
                        return (
                          <td key={column.key} className={cell}>
                            {row.aiScore === null ? <Empty /> : <AiScore score={row.aiScore} />}
                          </td>
                        );
                      case "rating":
                        return (
                          <td key={column.key} className={cn(cell, "tabular-nums")}>
                            {row.rating === null ? <Empty /> : `${row.rating}/10`}
                          </td>
                        );
                      case "stage":
                        return (
                          <td key={column.key} className="relative z-10 px-2 py-2">
                            {/* As wide as the stage's name, not the column: the column is for spacing. */}
                            <StageSelect
                              applicationId={row.id}
                              stage={row.stage}
                              onChanged={(next) => patchRows([row.id], { stage: next })}
                              className="h-8 w-auto max-w-full min-w-0 gap-1.5 border-transparent bg-transparent px-2 hover:bg-fill-hover dark:bg-transparent"
                            />
                          </td>
                        );
                      case "applied":
                        return (
                          <td key={column.key} className={cn(cell, "whitespace-nowrap text-muted-foreground")} title={format(new Date(row.submittedAt), "d MMM yyyy, HH:mm")}>
                            {appliedAgo(row.submittedAt)}
                          </td>
                        );
                      default: {
                        const id = column.key.slice(2);
                        return (
                          <td key={column.key} className={cn(cell, "truncate")} title={row.glance[id]}>
                            {row.glance[id] || <Empty />}
                          </td>
                        );
                      }
                    }
                  })}
                  <td className="relative z-10 py-2 pr-3">
                    <RowMenu
                      row={row}
                      onQuick={() => setQuick(row.id)}
                      onArchive={() => archive([row.id], !row.archived)}
                      onDelete={() => setConfirmDelete([row.id])}
                      disabled={pending}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted-foreground">{loading ? "Loading…" : "No applicants match these filters."}</p>}
      </div>
      </>
      )}
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
        Showing {shown.length.toLocaleString("en-US")}
        {loading ? (
          <span className="flex items-center gap-1.5">
            <Loader2 className="size-3.5 animate-spin" />
            Loading older applicants…
          </span>
        ) : range !== "all" ? (
          <span>
            · {RANGES[range].toLowerCase()}.{" "}
            <button type="button" className="underline underline-offset-4 hover:text-foreground" onClick={() => setRange("all")}>
              Show any time
            </button>
          </span>
        ) : null}
      </p>

      <ApplicantQuickView
        id={quick}
        ids={(board ? filtered.filter((row) => !row.archived) : shown).map((row) => row.id)}
        onOpenChange={setQuick}
        onMove={setQuick}
        onStage={(id, next) => patchRows([id], { stage: next })}
        onStar={(id, starred) => patchRows([id], { starred })}
      />

      <AlertDialog open={confirmDelete !== null} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirmDelete?.length === 1 ? "this applicant" : `${confirmDelete?.length ?? 0} applicants`}?</AlertDialogTitle>
            <AlertDialogDescription>Their answers, files, notes and history are deleted for good. To keep a record, archive instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                const list = confirmDelete ?? [];
                setConfirmDelete(null);
                archive(list, true);
              }}
              disabled={pending}
            >
              Archive instead
            </Button>
            <AlertDialogAction variant="destructive" onClick={remove} disabled={pending}>
              Delete for good
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** "2×": this person's other applications, on hover, with links to each. */
function RepeatBadge({ row }: { row: ApplicationRow }) {
  return (
    <HoverCard.Root openDelay={120} closeDelay={80}>
      <HoverCard.Trigger asChild>
        <button type="button" className="relative z-10 shrink-0 rounded bg-fill-active px-1 text-[11px] font-medium text-muted-foreground hover:text-foreground" aria-label={`Applied ${row.repeats + 1} times`}>
          {row.repeats + 1}×
        </button>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content align="start" sideOffset={6} className="z-50 w-96 rounded-xl border border-edge bg-popover p-2 text-popover-foreground shadow-lg">
          <p className="px-2 pt-1 pb-2 text-xs text-muted-foreground">Applied {row.repeats + 1} times</p>
          <ul className="flex flex-col gap-0.5">
            {[{ id: row.id, openingTitle: row.openingTitle, submittedAt: row.submittedAt, stage: row.stage }, ...row.others]
              .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
              .map((app) => (
                <li key={app.id}>
                  <Link
                    href={`/hiring/applicants/${app.id}`}
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-fill-hover"
                  >
                    {/* The row you came from is marked with a dot, not a background, so hover never doubles up. */}
                    <span className={cn("size-1.5 shrink-0 rounded-full", app.id === row.id ? "bg-foreground" : "bg-transparent")} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">
                      {app.openingTitle}
                      {app.id === row.id && <span className="sr-only"> (this one)</span>}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{format(new Date(app.submittedAt), "d MMM yyyy")}</span>
                    <StageBadge stage={app.stage} />
                  </Link>
                </li>
              ))}
          </ul>
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

function RowMenu({ row, onQuick, onArchive, onDelete, disabled }: { row: ApplicationRow; onQuick: () => void; onArchive: () => void; onDelete: () => void; disabled: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 opacity-50 group-hover:opacity-100 data-[state=open]:opacity-100" aria-label={`Actions for ${row.fullName}`} disabled={disabled}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onQuick}>
          <PanelRightOpen />
          Quick view
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/hiring/applicants/${row.id}`}>
            <ExternalLink />
            Open full page
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onArchive}>
          {row.archived ? <ArchiveRestore /> : <Archive />}
          {row.archived ? "Bring back" : "Archive"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function InlineFilter({ value, onChange, all, options, label }: { value: string; onChange: (value: string) => void; all: string; options: [string, string][]; label: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn("w-auto max-w-56 min-w-32", value !== "any" && "border-foreground/40 bg-fill-subtle")} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="any">{all}</SelectItem>
        {options.map(([key, text]) => (
          <SelectItem key={key} value={key}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Empty() {
  return <span className="text-muted-foreground/50">—</span>;
}
