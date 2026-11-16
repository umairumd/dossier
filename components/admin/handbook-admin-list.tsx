"use client";

import { useMemo, useState } from "react";
import { HandbookKindTag } from "@/components/handbook/kind-tag";
import {
  DataList,
  DataListChevron,
  DataListRow,
  DataListSection,
} from "@/components/shared/data-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput, FilterToolbar, filterSelectTriggerClassName } from "@/components/shared/filter-toolbar";
import { SegmentedFilter } from "@/components/shared/segmented-filter";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HandbookKind } from "@/types/handbook";

// Organization > Handbook: the list of documents with a search box and two
// filters, so one document can be found among dozens without scrolling.

const COLUMNS = "minmax(0,1fr) 8rem 11rem 6rem 5rem 2rem";

export interface HandbookAdminRow {
  id: string;
  title: string;
  summary: string | null;
  kind: HandbookKind;
  audience: string;
  status: { label: string; variant: "success" | "warning" | "neutral" | "info" | "danger" };
  /** Never published, published, or published with newer unpublished edits. */
  state: "draft" | "published";
  progress: { current: number; total: number } | null;
  updated: string;
  archived: boolean;
}

type KindFilter = "all" | HandbookKind;
type StateFilter = "all" | "published" | "draft";

const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "policy", label: "Policies" },
  { value: "sop", label: "SOPs" },
  { value: "jd", label: "Job descriptions" },
  { value: "guide", label: "Guides" },
];

export function HandbookAdminList({ rows }: { rows: HandbookAdminRow[] }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [state, setState] = useState<StateFilter>("all");

  const live = useMemo(() => rows.filter((row) => !row.archived), [rows]);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (row: HandbookAdminRow) => {
      if (kind !== "all" && row.kind !== kind) return false;
      if (state !== "all" && !row.archived && row.state !== state) return false;
      if (state !== "all" && row.archived) return false;
      if (!needle) return true;
      return `${row.title} ${row.summary ?? ""} ${row.audience}`.toLowerCase().includes(needle);
    };
  }, [query, kind, state]);

  const active = live.filter(matches);
  const archived = rows.filter((row) => row.archived).filter(matches);
  const filtering = query.trim() !== "" || kind !== "all" || state !== "all";

  const renderRow = (row: HandbookAdminRow) => (
    <DataListRow
      key={row.id}
      href={row.archived ? undefined : `/organization/handbook/${row.id}`}
      label={row.archived ? undefined : `Edit ${row.title}`}
    >
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <HandbookKindTag kind={row.kind} />
          <span
            className={
              row.archived ? "truncate text-sm font-medium text-muted-foreground" : "truncate text-sm font-medium"
            }
          >
            {row.title}
          </span>
        </span>
        <span className="truncate text-[13px] text-muted-foreground">
          <span className="md:hidden">{row.audience}</span>
          <span className="hidden md:inline">{row.summary ?? "No summary"}</span>
        </span>
      </span>
      <span className="flex justify-end md:justify-start">
        <Badge variant={row.status.variant}>{row.status.label}</Badge>
      </span>
      <span className="hidden truncate text-[13px] text-muted-foreground md:block">{row.audience}</span>
      <span className="hidden text-[13px] tabular-nums text-muted-foreground md:block">
        {row.progress ? (
          <span className={row.progress.current === row.progress.total ? "text-ok" : undefined}>
            {row.progress.current} of {row.progress.total}
          </span>
        ) : (
          "—"
        )}
      </span>
      <span className="hidden text-[13px] tabular-nums text-muted-foreground md:block">{row.updated}</span>
      <DataListChevron show={!row.archived} />
    </DataListRow>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <FilterToolbar
            search={
              <FilterSearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search by title, summary or who can see it…"
              />
            }
            filters={[
              <Select key="kind" value={kind} onValueChange={(value) => setKind(value as KindFilter)}>
                <SelectTrigger className={filterSelectTriggerClassName} aria-label="Document type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KIND_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>,
            ]}
          />
        </div>
        <SegmentedFilter
          label="Status"
          value={state}
          onChange={setState}
          options={[
            { value: "all", label: "All", count: live.length },
            { value: "published", label: "Published", count: live.filter((row) => row.state === "published").length },
            { value: "draft", label: "Drafts", count: live.filter((row) => row.state === "draft").length },
          ]}
        />
      </div>

      {active.length === 0 && archived.length === 0 ? (
        <EmptyState
          illustration="search"
          title="No documents match"
          description={filtering ? "Try a different search, type or status." : undefined}
        />
      ) : (
        <DataList columns={COLUMNS} header={["Document", "Status", "Who can see it", "Read", "Updated", ""]}>
          {active.map(renderRow)}
          {archived.length > 0 && (
            <>
              <DataListSection title="Archived" aside={archived.length} />
              {archived.map(renderRow)}
            </>
          )}
        </DataList>
      )}
    </div>
  );
}
