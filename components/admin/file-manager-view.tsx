"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  FileViewer,
  type FileViewerState,
  prefetchFileLink,
  warmViewerFor,
} from "@/components/shared/file-viewer";
import {
  FilterSearchInput,
  filterSelectTriggerClassName,
} from "@/components/shared/filter-toolbar";
import { SegmentedFilter } from "@/components/shared/segmented-filter";
import { ListToolbar } from "@/components/shared/list-toolbar";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Meter } from "@/components/ui/meter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  openStoredFile,
  previewStorageCleanup,
  removeStoredFiles,
  runStorageCleanup,
} from "@/lib/actions/admin/files";
import {
  KEEP_MONTHS_OPTIONS,
  MAX_FILE_BYTES,
  MAX_REMOVE_AT_ONCE,
  MIN_SIZE_OPTIONS,
  STORAGE_CRITICAL_AT,
  STORAGE_WARN_AT,
  UNATTACHED_AFTER_HOURS,
  checkCleanupRule,
  cleanupRuleLabel,
  fileKind,
  formatBytes,
  monthsLabel,
  ownerLabel,
  percentUsed,
  storageLevel,
  type FileKind,
} from "@/lib/storage/rules";
import type {
  CleanupPreview,
  FileManager,
  ManagedFile,
  MonthUsage,
} from "@/lib/supabase/queries/admin/files";
import { cn } from "@/lib/utils";

// Activity > Files: the organization's storage in one place. How full it
// is, what is using the room, and every file, largest first, so space can
// be freed by removing what is no longer needed.

type Filter = "all" | "images" | "documents" | "loose";
type Sort = "largest" | "oldest" | "newest";

const PAGE = 40;

const SORTS: { value: Sort; label: string }[] = [
  { value: "largest", label: "Largest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "newest", label: "Newest first" },
];

const ICON: Record<FileKind, typeof FileText> = {
  image: ImageIcon,
  pdf: FileText,
  document: FileText,
  text: FileText,
  sheet: FileSpreadsheet,
  slides: Presentation,
};

const LEVEL_NOTE = {
  ok: null,
  warning:
    "Storage is filling up. Nothing has stopped; this is a good time to remove files nobody needs.",
  critical:
    "Very little room is left. When it runs out, new uploads stop until space is freed.",
  full: "Storage is full, so new uploads are paused. Everything already stored keeps working. Remove files to make room.",
} as const;

function monthName(month: string): string {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1, 1)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
}

// Removing in bulk by rule: keep the last few months, or only clear the big
// files, or both. Shows what would go before anything does.
type Breakdown = {
  type: string;
  label: string;
  bytes: number;
  count: number;
}[];

function FreeUpSpaceDialog({
  open,
  onOpenChange,
  initial,
  byMonth,
  breakdown,
  safetyCopy,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: CleanupPreview | null;
  byMonth: MonthUsage[] | null;
  breakdown: Breakdown;
  safetyCopy: FileManager["safetyCopy"];
  onDone: () => void;
}) {
  const router = useRouter();
  const [keepMonths, setKeepMonths] = useState(1);
  const [minBytes, setMinBytes] = useState(0);
  const [preview, setPreview] = useState<CleanupPreview | null>(initial);
  const [confirming, setConfirming] = useState(false);
  const [checking, startChecking] = useTransition();
  const [running, startRunning] = useTransition();

  const rule = checkCleanupRule({ keepMonths, minBytes });

  const change = (next: { keepMonths: number; minBytes: number }) => {
    setKeepMonths(next.keepMonths);
    setMinBytes(next.minBytes);
    setPreview(null);
    if (!checkCleanupRule(next)) return;
    startChecking(async () => {
      const result = await previewStorageCleanup(next);
      if (result.ok) setPreview(result.preview);
      else toast.error(result.error);
    });
  };

  const run = () =>
    startRunning(async () => {
      const result = await runStorageCleanup({ keepMonths, minBytes });
      setConfirming(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.remaining > 0
          ? `Removed ${result.removed} files · ${formatBytes(result.freedBytes)} freed. ${result.remaining} more match: run it again.`
          : `Removed ${result.removed} ${result.removed === 1 ? "file" : "files"} · ${formatBytes(result.freedBytes)} freed`,
      );
      setPreview(null);
      change({ keepMonths, minBytes });
      onDone();
      router.refresh();
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Free up space</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-5">
          {byMonth === null ? (
            <p className="rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-warn ring-1 ring-inset ring-warn/25">
              Removing files by age isn&apos;t available yet. Run the
              storage_cleanup migration in Supabase to turn it on.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Remove files in bulk. Nothing is deleted until you confirm.
                Handbook files and staff documents are always kept.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Remove files uploaded
                  </span>
                  <Select
                    value={String(keepMonths)}
                    onValueChange={(value) =>
                      change({ keepMonths: Number(value), minBytes })
                    }
                  >
                    <SelectTrigger
                      className={filterSelectTriggerClassName}
                      aria-label="Remove files uploaded"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KEEP_MONTHS_OPTIONS.map((months) => (
                        <SelectItem key={months} value={String(months)}>
                          More than {monthsLabel(months)} ago
                        </SelectItem>
                      ))}
                      <SelectItem value="0">At any time</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    That are
                  </span>
                  <Select
                    value={String(minBytes)}
                    onValueChange={(value) =>
                      change({ keepMonths, minBytes: Number(value) })
                    }
                  >
                    <SelectTrigger
                      className={filterSelectTriggerClassName}
                      aria-label="That are"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MIN_SIZE_OPTIONS.map((bytes) => (
                        <SelectItem key={bytes} value={String(bytes)}>
                          {bytes === 0
                            ? "Any size"
                            : `Larger than ${formatBytes(bytes)}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-fill-subtle px-4 py-3">
                <span className="text-sm">
                  {!rule ? (
                    <span className="text-muted-foreground">
                      Choose an age or a size. Everything at once can&apos;t be
                      removed here.
                    </span>
                  ) : checking || !preview ? (
                    <span className="text-muted-foreground">Counting…</span>
                  ) : preview.count === 0 ? (
                    <span className="text-muted-foreground">
                      Nothing would be removed: no files are{" "}
                      {cleanupRuleLabel(rule)}.
                    </span>
                  ) : (
                    <>
                      <span className="text-muted-foreground">
                        This would remove{" "}
                      </span>
                      <span className="font-medium tabular-nums">
                        {preview.count} {preview.count === 1 ? "file" : "files"}{" "}
                        · {formatBytes(preview.bytes)}
                      </span>
                      <span className="text-muted-foreground">
                        : every file {cleanupRuleLabel(rule)}.
                      </span>
                    </>
                  )}
                </span>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={
                    !rule || checking || !preview || preview.count === 0
                  }
                  onClick={() => setConfirming(true)}
                >
                  <Trash2 aria-hidden />
                  Remove these files
                </Button>
              </div>
            </>
          )}

          {breakdown.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                What is using the space
              </span>
              <ul className="grid grid-cols-1 gap-x-8 gap-y-1.5 sm:grid-cols-2">
                {breakdown.map((group) => (
                  <li
                    key={group.type}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0 truncate">
                      {group.label}
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {group.count} {group.count === 1 ? "file" : "files"}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatBytes(group.bytes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {byMonth && byMonth.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Uploaded in
              </span>
              <ul className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                {byMonth.slice(0, 12).map((month) => (
                  <li
                    key={month.month}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0 truncate">
                      {monthName(month.month)}
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {month.count} {month.count === 1 ? "file" : "files"}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatBytes(month.bytes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-col gap-1 border-t border-line pt-4 text-xs leading-relaxed text-muted-foreground">
            <p>
              Safety copy of your data:{" "}
              {safetyCopy
                ? `${new Date(`${safetyCopy.date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })} · ${safetyCopy.tables} tables · ${formatBytes(safetyCopy.bytes)}${safetyCopy.complete ? "" : " · incomplete"}`
                : "none in the last few days"}
            </p>
            <p>
              One file can be up to {formatBytes(MAX_FILE_BYTES)}. Owners get an
              email at {Math.round(STORAGE_WARN_AT * 100)}% and{" "}
              {Math.round(STORAGE_CRITICAL_AT * 100)}%, and uploads pause at
              100%. Uploads that were never attached are cleared after{" "}
              {UNATTACHED_AFTER_HOURS} hours.
            </p>
          </div>
        </DialogBody>
      </DialogContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {preview?.count ?? 0}{" "}
              {preview?.count === 1 ? "file" : "files"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Every file {rule ? cleanupRuleLabel(rule) : ""} is deleted for
              good, freeing {formatBytes(preview?.bytes ?? 0)}. They disappear
              from the tasks, reports and announcements they were attached to.
              Handbook files are kept. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={running}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={running}
              onClick={(event) => {
                event.preventDefault();
                run();
              }}
            >
              {running ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

export function FileManagerView({
  manager,
  timeZone,
}: {
  manager: FileManager;
  timeZone: string;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("largest");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [removing, startRemoving] = useTransition();
  const [viewing, setViewing] = useState<FileViewerState | null>(null);
  const [freeing, setFreeing] = useState(false);

  const { files, usedBytes, limitBytes } = manager;
  const level = storageLevel(usedBytes, limitBytes);
  const percent = percentUsed(usedBytes, limitBytes);

  const day = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  const counts = useMemo(
    () => ({
      all: files.length,
      images: files.filter((file) => fileKind(file.contentType) === "image")
        .length,
      documents: files.filter((file) => fileKind(file.contentType) !== "image")
        .length,
      loose: files.filter((file) => !file.attached).length,
    }),
    [files],
  );

  // What is using the room, biggest first.
  const breakdown = useMemo(() => {
    const groups = new Map<string, { bytes: number; count: number }>();
    for (const file of files) {
      const group = groups.get(file.ownerType) ?? { bytes: 0, count: 0 };
      group.bytes += file.sizeBytes;
      group.count += 1;
      groups.set(file.ownerType, group);
    }
    return [...groups.entries()]
      .map(([type, group]) => ({ type, label: ownerLabel(type), ...group }))
      .sort((a, b) => b.bytes - a.bytes);
  }, [files]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = files.filter((file) => {
      const kind = fileKind(file.contentType);
      if (filter === "images" && kind !== "image") return false;
      if (filter === "documents" && kind === "image") return false;
      if (filter === "loose" && file.attached) return false;
      if (!needle) return true;
      return `${file.name} ${file.uploaderName ?? ""} ${ownerLabel(file.ownerType)}`
        .toLowerCase()
        .includes(needle);
    });
    if (sort === "largest")
      return list.sort((a, b) => b.sizeBytes - a.sizeBytes);
    const direction = sort === "oldest" ? 1 : -1;
    return list.sort(
      (a, b) => direction * a.createdAt.localeCompare(b.createdAt),
    );
  }, [files, filter, sort, query]);

  const visible = filtered.slice(0, shown);
  const chosen = files.filter((file) => selected.has(file.id));
  const chosenBytes = chosen.reduce((sum, file) => sum + file.sizeBytes, 0);
  const allVisibleChosen =
    visible.length > 0 && visible.every((file) => selected.has(file.id));

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_REMOVE_AT_ONCE) next.add(id);
      else toast.error(`Remove up to ${MAX_REMOVE_AT_ONCE} files at a time.`);
      return next;
    });

  const toggleVisible = () =>
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleChosen) {
        for (const file of visible) next.delete(file.id);
      } else {
        for (const file of visible) {
          if (next.size >= MAX_REMOVE_AT_ONCE) break;
          next.add(file.id);
        }
      }
      return next;
    });

  const open = (file: ManagedFile) => {
    warmViewerFor([file]);
    setViewing({ files: visible, index: visible.indexOf(file) });
  };

  const remove = () =>
    startRemoving(async () => {
      const result = await removeStoredFiles([...selected]);
      setConfirming(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Removed ${result.removed} ${result.removed === 1 ? "file" : "files"} · ${formatBytes(result.freedBytes)} freed`,
      );
      setSelected(new Set());
      router.refresh();
    });

  if (!manager.tableReady || !manager.connected) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            illustration="submitted"
            title="File storage isn't connected yet"
            description={
              manager.tableReady
                ? "Once the storage settings are added, every file your team attaches will be listed here."
                : "Run the files migration in Supabase, then add the storage settings. Every file your team attaches will be listed here."
            }
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="surface-card flex flex-col gap-3 rounded-xl bg-card px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="shrink-0 text-sm tabular-nums">
            <span className="font-semibold">{formatBytes(usedBytes)}</span>
            <span className="text-muted-foreground">
              {" "}
              of {formatBytes(limitBytes)}
            </span>
          </span>
          <Meter
            value={usedBytes}
            max={limitBytes}
            tone={level === "ok" ? "neutral" : "warning"}
            label="Storage used"
            className={cn(
              "h-1.5 min-w-16 flex-1",
              level === "full" && "[&>div]:bg-destructive",
            )}
          />
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {percent}%
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setFreeing(true)}
          className="shrink-0"
        >
          <Sparkles aria-hidden />
          Free up space
        </Button>
      </div>

      {LEVEL_NOTE[level] ? (
        <p
          className={cn(
            "rounded-lg px-3 py-2 text-[13px] ring-1 ring-inset",
            level === "full"
              ? "bg-destructive/10 text-destructive ring-destructive/25"
              : "bg-warn/10 text-warn ring-warn/25",
          )}
        >
          {LEVEL_NOTE[level]}
        </p>
      ) : null}

      <FreeUpSpaceDialog
        open={freeing}
        onOpenChange={setFreeing}
        initial={manager.defaultCleanup}
        byMonth={manager.byMonth}
        breakdown={breakdown}
        safetyCopy={manager.safetyCopy}
        onDone={() => setSelected(new Set())}
      />

      <ListToolbar
        active={(query.trim() ? 1 : 0) + (sort !== "largest" ? 1 : 0) + (filter !== "all" ? 1 : 0)}
        className="flex flex-col gap-2 lg:flex-row lg:items-center"
      >
        <div className="min-w-0 flex-1">
          <FilterSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search by file name, person or place…"
          />
        </div>
        <div className="lg:w-44">
          <Select
            value={sort}
            onValueChange={(value) => setSort(value as Sort)}
          >
            <SelectTrigger
              className={filterSelectTriggerClassName}
              aria-label="Sort files"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
            { value: "images", label: "Images", count: counts.images },
            { value: "documents", label: "Documents", count: counts.documents },
            { value: "loose", label: "Not attached", count: counts.loose },
          ]}
        />
      </ListToolbar>

      <Card>
        <CardTitleHeader
          title="Files"
          aside={
            selected.size > 0 ? (
              <span className="flex items-center gap-3">
                <span className="tabular-nums">
                  {selected.size} selected · {formatBytes(chosenBytes)}
                </span>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setConfirming(true)}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              </span>
            ) : manager.truncated ? (
              `Largest ${files.length} shown`
            ) : null
          }
        />
        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState
              illustration={files.length === 0 ? "submitted" : "search"}
              title={files.length === 0 ? "No files yet" : "Nothing matches"}
              description={
                files.length === 0
                  ? "Files your team attaches will appear here, largest first."
                  : "Try a different search or filter."
              }
            />
          ) : (
            <>
              <label className="flex w-fit cursor-pointer items-center gap-3 pb-2 text-xs text-muted-foreground">
                <Checkbox
                  checked={allVisibleChosen}
                  onCheckedChange={toggleVisible}
                  aria-label="Select all shown"
                />
                Select all shown
              </label>
              <ul className="flex flex-col divide-y divide-line border-t border-line">
                {visible.map((file) => {
                  const Icon = ICON[fileKind(file.contentType)];
                  const on = selected.has(file.id);
                  return (
                    <li
                      key={file.id}
                      className="flex items-center gap-3 py-2.5"
                    >
                      <Checkbox
                        checked={on}
                        onCheckedChange={() => toggle(file.id)}
                        aria-label={`Select ${file.name}`}
                      />
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill-active text-muted-foreground">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm">{file.name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {ownerLabel(file.ownerType)} ·{" "}
                          {file.uploaderName ?? "Former employee"} ·{" "}
                          {day(file.createdAt)}
                        </span>
                      </span>
                      {!file.attached ? (
                        <Badge
                          variant="neutral"
                          className="shrink-0 max-sm:hidden"
                        >
                          Not attached
                        </Badge>
                      ) : null}
                      <span className="w-16 shrink-0 text-right text-sm tabular-nums text-muted-foreground">
                        {formatBytes(file.sizeBytes)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => open(file)}
                        onMouseEnter={() =>
                          prefetchFileLink(file.id, openStoredFile)
                        }
                        aria-label={`View ${file.name}`}
                        title="View"
                      >
                        <Eye aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </>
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

      <FileViewer
        state={viewing}
        onChange={setViewing}
        resolveLink={openStoredFile}
      />

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove{" "}
              {chosen.length === 1
                ? `"${chosen[0].name}"`
                : `${chosen.length} files`}
              ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This frees {formatBytes(chosenBytes)}. The files are deleted for
              good and disappear from the tasks, reports or announcements they
              were attached to. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={(event) => {
                event.preventDefault();
                remove();
              }}
            >
              {removing ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
