"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  HandbookAudiencePicker,
  type PickerPerson,
} from "@/components/admin/handbook-audience-picker";
import { HandbookKindTag } from "@/components/handbook/kind-tag";
import {
  DataList,
  DataListChevron,
  DataListRow,
  DataListSection,
} from "@/components/shared/data-list";
import { EmptyState } from "@/components/shared/empty-state";
import {
  FilterSearchInput,
  filterSelectTriggerClassName,
} from "@/components/shared/filter-toolbar";
import { SegmentedFilter } from "@/components/shared/segmented-filter";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  bulkUpdateHandbookDocs,
  type HandbookBulkChange,
} from "@/lib/actions/admin/handbook";
import { HANDBOOK_KIND_LABELS, HANDBOOK_KINDS } from "@/lib/handbook/format";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HandbookAudience, HandbookKind } from "@/types/handbook";

// Organization > Handbook: the list of documents with a search box and two
// filters, so one document can be found among dozens without scrolling.
// Ticking documents shows a bar to change a setting on all of them at once.

const COLUMNS = "minmax(0,1fr) 8rem 11rem 6rem 5rem 2rem";

export interface HandbookAdminRow {
  id: string;
  title: string;
  summary: string | null;
  kind: HandbookKind;
  audience: string;
  status: {
    label: string;
    variant: "success" | "warning" | "neutral" | "info" | "danger";
  };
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

export function HandbookAdminList({
  rows,
  departments,
  people,
  designations,
}: {
  rows: HandbookAdminRow[];
  /** For "Change audience". */
  departments: { id: string; name: string }[];
  people: PickerPerson[];
  designations: string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [audiences, setAudiences] = useState<HandbookAudience[]>([]);
  const [saving, startSaving] = useTransition();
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
      return `${row.title} ${row.summary ?? ""} ${row.audience}`
        .toLowerCase()
        .includes(needle);
    };
  }, [query, kind, state]);

  const active = live.filter(matches);
  const archived = rows.filter((row) => row.archived).filter(matches);
  const filtering = query.trim() !== "" || kind !== "all" || state !== "all";

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allShown =
    active.length > 0 && active.every((row) => selected.has(row.id));
  const toggleAll = () =>
    setSelected((current) => {
      const next = new Set(current);
      for (const row of active) {
        if (allShown) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });

  const apply = (change: HandbookBulkChange, done: string) =>
    startSaving(async () => {
      const result = await bulkUpdateHandbookDocs([...selected], change);
      if (!result.success) {
        toast.error(result.error ?? "Couldn't update the documents.");
        return;
      }
      toast.success(
        `${done} for ${result.updated} ${result.updated === 1 ? "document" : "documents"}.`,
      );
      setAudienceOpen(false);
      setSelected(new Set());
      router.refresh();
    });

  const renderRow = (row: HandbookAdminRow) => (
    <DataListRow
      key={row.id}
      href={row.archived ? undefined : `/organization/handbook/${row.id}`}
      label={row.archived ? undefined : `Edit ${row.title}`}
    >
      <span className="flex min-w-0 items-center gap-3">
        {!row.archived ? (
          <span className="relative z-10 flex">
            <Checkbox
              checked={selected.has(row.id)}
              onCheckedChange={() => toggle(row.id)}
              aria-label={`Select ${row.title}`}
            />
          </span>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-2">
            <HandbookKindTag kind={row.kind} />
            <span
              className={
                row.archived
                  ? "truncate text-sm font-medium text-muted-foreground"
                  : "truncate text-sm font-medium"
              }
            >
              {row.title}
            </span>
          </span>
          <span className="truncate text-[13px] text-muted-foreground">
            <span className="md:hidden">{row.audience}</span>
            <span className="hidden md:inline">
              {row.summary ?? "No summary"}
            </span>
          </span>
        </span>
      </span>
      <span className="flex justify-end md:justify-start">
        <Badge variant={row.status.variant}>{row.status.label}</Badge>
      </span>
      <span className="hidden truncate text-[13px] text-muted-foreground md:block">
        {row.audience}
      </span>
      <span className="hidden text-[13px] tabular-nums text-muted-foreground md:block">
        {row.progress ? (
          <span
            className={
              row.progress.current === row.progress.total
                ? "text-ok"
                : undefined
            }
          >
            {row.progress.current} of {row.progress.total}
          </span>
        ) : (
          "—"
        )}
      </span>
      <span className="hidden text-[13px] tabular-nums text-muted-foreground md:block">
        {row.updated}
      </span>
      <DataListChevron show={!row.archived} />
    </DataListRow>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        active={(query.trim() ? 1 : 0) + (kind !== "all" ? 1 : 0) + (state !== "all" ? 1 : 0)}
        className="flex flex-col gap-2 lg:flex-row lg:items-center"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="min-w-0 flex-1">
            <FilterSearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search by title, summary or who can see it…"
            />
          </div>
          <div className="w-36 shrink-0 sm:w-44">
            <Select value={kind} onValueChange={(value) => setKind(value as KindFilter)}>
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
            </Select>
          </div>
        </div>
        <SegmentedFilter
          label="Status"
          value={state}
          onChange={setState}
          options={[
            { value: "all", label: "All", count: live.length },
            {
              value: "published",
              label: "Published",
              count: live.filter((row) => row.state === "published").length,
            },
            {
              value: "draft",
              label: "Drafts",
              count: live.filter((row) => row.state === "draft").length,
            },
          ]}
        />
      </ListToolbar>

      {selected.size > 0 ? (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 shadow-(--card-shadow) ring-1 ring-edge">
          <span className="mr-1 text-sm font-medium tabular-nums">
            {selected.size} selected
          </span>
          <Select
            value=""
            onValueChange={(value) =>
              apply(
                { kind: value as HandbookKind },
                `Type set to ${HANDBOOK_KIND_LABELS[value as HandbookKind]}`,
              )
            }
          >
            <SelectTrigger
              size="sm"
              className="w-auto"
              aria-label="Change type"
              disabled={saving}
            >
              <SelectValue placeholder="Change type" />
            </SelectTrigger>
            <SelectContent>
              {HANDBOOK_KINDS.map((option) => (
                <SelectItem key={option} value={option}>
                  {HANDBOOK_KIND_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value=""
            onValueChange={(value) =>
              apply(
                { startHere: value === "on" },
                value === "on"
                  ? "Added to Start here"
                  : "Removed from Start here",
              )
            }
          >
            <SelectTrigger
              size="sm"
              className="w-auto"
              aria-label="Start here"
              disabled={saving}
            >
              <SelectValue placeholder="Start here" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="on">Add to Start here</SelectItem>
              <SelectItem value="off">Remove from Start here</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value=""
            onValueChange={(value) =>
              apply(
                { requiresAck: value === "on" },
                value === "on"
                  ? "People asked to confirm"
                  : "Confirmation turned off",
              )
            }
          >
            <SelectTrigger
              size="sm"
              className="w-auto"
              aria-label="Ask to confirm"
              disabled={saving}
            >
              <SelectValue placeholder="Ask to confirm" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="on">Ask people to confirm</SelectItem>
              <SelectItem value="off">Don&apos;t ask to confirm</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => {
              setAudiences([]);
              setAudienceOpen(true);
            }}
          >
            Change audience
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => setSelected(new Set())}
          >
            Clear
          </Button>
        </div>
      ) : null}

      <Dialog open={audienceOpen} onOpenChange={setAudienceOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Change who can see{" "}
              {selected.size === 1
                ? "this document"
                : `${selected.size} documents`}
            </DialogTitle>
            <DialogDescription>
              This replaces each document&apos;s current audience. No one is
              notified.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3">
            <HandbookAudiencePicker
              value={audiences}
              onChange={setAudiences}
              departments={departments}
              people={people}
              designations={designations}
            />
            {audiences.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                With no one added, only owners and admins can open them (job
                descriptions still reach their designation).
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAudienceOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              onClick={() => apply({ audiences }, "Audience changed")}
              disabled={saving}
            >
              {saving ? "Saving…" : "Apply"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {active.length > 0 ? (
        <label className="-mb-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <Checkbox
            checked={allShown}
            onCheckedChange={toggleAll}
            aria-label="Select all shown"
          />
          Select all shown
        </label>
      ) : null}

      {active.length === 0 && archived.length === 0 ? (
        <EmptyState
          illustration="search"
          title="No documents match"
          description={
            filtering ? "Try a different search, type or status." : undefined
          }
        />
      ) : (
        <DataList
          columns={COLUMNS}
          header={[
            "Document",
            "Status",
            "Who can see it",
            "Read",
            "Updated",
            "",
          ]}
        >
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
