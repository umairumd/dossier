"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Plus, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FileViewer, type FileViewerState, prefetchFileLinks, warmViewerFor } from "@/components/shared/file-viewer";
import { STAGE_DOT } from "@/components/hiring/stage-badge";
import { attachApplicationFiles, saveNotes, setRating, setStage } from "@/lib/actions/admin/hiring";
import { removeFile } from "@/lib/actions/files";
import { uploadFile } from "@/lib/storage/client";
import { STAGES, stageLabel, stageTone, type Stage } from "@/lib/hiring/schema";
import type { ActivityEntry, ApplicationFile } from "@/lib/hiring/types";
import { formatBytes } from "@/lib/storage/rules";
import { cn } from "@/lib/utils";

export function StagePicker({ applicationId, stage }: { applicationId: string; stage: Stage }) {
  const router = useRouter();
  const [current, setCurrent] = useState<Stage>(stage);
  const [pending, startTransition] = useTransition();

  function pick(next: Stage) {
    if (next === current) return;
    const before = current;
    setCurrent(next);
    startTransition(async () => {
      const result = await setStage([applicationId], next);
      if (!result.ok) {
        setCurrent(before);
        return void toast.error(result.error);
      }
      router.refresh();
    });
  }

  return (
    <div role="radiogroup" aria-label="Stage" className="flex flex-wrap gap-1 rounded-xl bg-fill-hover p-1 ring-1 ring-inset ring-edge">
      {STAGES.map((item) => {
        const on = item.key === current;
        return (
          <button
            key={item.key}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={pending}
            onClick={() => pick(item.key)}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              on ? "bg-card font-medium text-foreground shadow-sm ring-1 ring-edge" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className={cn("size-2 rounded-full", STAGE_DOT[item.tone])} aria-hidden />
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** 1 to 10 as a row of cells: click to rate, click the same number again to clear. */
export function RatingPicker({ applicationId, rating }: { applicationId: string; rating: number | null }) {
  const router = useRouter();
  const [current, setCurrent] = useState<number | null>(rating);
  const [hover, setHover] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  function pick(value: number) {
    const next = value === current ? null : value;
    const before = current;
    setCurrent(next);
    startTransition(async () => {
      const result = await setRating(applicationId, next);
      if (!result.ok) {
        setCurrent(before);
        return void toast.error(result.error);
      }
      router.refresh();
    });
  }

  const lit = hover ?? current;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-muted-foreground">Your rating</span>
        <span className="text-xs tabular-nums">{current === null ? <span className="text-muted-foreground">Not rated</span> : `${current}/10`}</span>
      </div>
      <div role="radiogroup" aria-label="Rating out of 10" className="grid grid-cols-10 gap-1" onMouseLeave={() => setHover(null)}>
        {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={current === value}
            aria-label={`${value} out of 10`}
            disabled={pending}
            onMouseEnter={() => setHover(value)}
            onFocus={() => setHover(value)}
            onBlur={() => setHover(null)}
            onClick={() => pick(value)}
            className={cn(
              "h-7 rounded-md text-[11px] font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              lit !== null && value <= lit ? "bg-foreground text-background" : "bg-fill-active text-muted-foreground hover:text-foreground",
            )}
          >
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The applicant's files: those sent with the form, and those admins add (a test task, a portfolio). Drop files anywhere on it. */
export function ApplicantFiles({ applicationId, files }: { applicationId: string; files: ApplicationFile[] }) {
  const router = useRouter();
  const [viewing, setViewing] = useState<FileViewerState | null>(null);
  const [uploading, setUploading] = useState<{ name: string; progress: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  async function add(list: FileList | File[] | null) {
    const picked = [...(list ?? [])];
    if (picked.length === 0 || uploading) return;
    const done: string[] = [];
    for (const file of picked) {
      setUploading({ name: file.name, progress: 0 });
      const result = await uploadFile("application", applicationId, file, { keepOriginal: true, onProgress: (progress) => setUploading({ name: file.name, progress }) });
      if (!result.ok) {
        toast.error(`${file.name}: ${result.error}`);
        continue;
      }
      done.push(result.file.id);
    }
    setUploading(null);
    if (input.current) input.current.value = "";
    if (done.length === 0) return;
    const attached = await attachApplicationFiles(applicationId, done);
    if (!attached.ok) return void toast.error(attached.error);
    toast.success(done.length === 1 ? "File added." : `${done.length} files added.`);
    router.refresh();
  }

  function remove(file: ApplicationFile) {
    startTransition(async () => {
      const result = await removeFile(file.id);
      if (!result.ok) return void toast.error(result.error ?? "Couldn't remove the file.");
      toast.success("File removed.");
      router.refresh();
    });
  }

  return (
    <section
      aria-label="Files"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void add(event.dataTransfer.files);
      }}
      className={cn("surface-card relative flex flex-col gap-3 rounded-xl bg-card p-4 transition-shadow", dragging && "ring-2 ring-foreground/40")}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          Files {files.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{files.length}</span>}
        </h2>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Add files" title="Add files" disabled={!!uploading} onClick={() => input.current?.click()}>
          <Plus />
        </Button>
      </div>

      {files.length === 0 && !uploading ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={cn(
            "flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            dragging ? "border-foreground/50 bg-fill-subtle" : "border-edge hover:bg-fill-subtle",
          )}
        >
          <span className="flex size-9 items-center justify-center rounded-full bg-fill-active">
            <UploadCloud className="size-4 text-muted-foreground" />
          </span>
          <span className="text-[13px] font-medium">Drop files here</span>
          <span className="text-xs text-muted-foreground">A test task, a portfolio, anything worth keeping with them</span>
        </button>
      ) : (
        <ul className="flex flex-col gap-1">
          {files.map((file, index) => (
            <li key={file.id} className="group -mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-fill-subtle">
              <button
                type="button"
                onClick={() => setViewing({ files, index })}
                onMouseEnter={() => {
                  prefetchFileLinks([file.id]);
                  warmViewerFor([file]);
                }}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none focus-visible:underline"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-fill-active text-[9px] font-semibold uppercase text-muted-foreground">
                  {file.name.split(".").pop()?.slice(0, 4) ?? "file"}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[13px] font-medium">{file.name}</span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {file.questionLabel ? file.questionLabel : `Added by ${file.addedBy ?? "an admin"}`} · {formatBytes(file.sizeBytes)}
                  </span>
                </span>
              </button>
              {!file.questionLabel && (
                <Button variant="ghost" size="icon" className="size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Remove ${file.name}`} disabled={pending} onClick={() => remove(file)}>
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
          {uploading && (
            <li className="flex flex-col gap-1.5 px-0 py-1.5">
              <span className="truncate text-[13px]">{uploading.name}</span>
              <span className="h-1 overflow-hidden rounded-full bg-fill-active">
                <span className="block h-full bg-foreground transition-[width]" style={{ width: `${Math.round(uploading.progress * 100)}%` }} />
              </span>
            </li>
          )}
        </ul>
      )}
      {dragging && files.length > 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-card/90 text-[13px] font-medium">Drop to add</div>
      )}
      <input ref={input} type="file" multiple className="sr-only" onChange={(event) => add(event.target.files)} aria-label="Add files" tabIndex={-1} />
      <FileViewer state={viewing} onChange={setViewing} />
    </section>
  );
}

const DOT_FOR_KIND: Record<ActivityEntry["kind"], string> = {
  applied: "bg-info",
  imported: "bg-info",
  stage: "",
  rating: "bg-warn",
  note: "bg-muted-foreground/40",
};

function describe(entry: ActivityEntry): string {
  const who = entry.actorName ?? "Someone";
  switch (entry.kind) {
    case "applied":
      return "Applied through the careers site";
    case "imported":
      return entry.body ?? "Imported";
    case "stage":
      return `${who} moved to ${stageLabel(entry.toStage ?? "")}`;
    case "rating":
      return `${who}: ${entry.body ?? "rated"}`;
    case "note":
      return entry.body ?? "";
  }
}

/**
 * A notepad shared by the admins: what's typed stays, saved a moment after
 * typing stops (and when leaving the box). No button to press.
 */
export function NotesPad({ applicationId, notes }: { applicationId: string; notes: { text: string; updatedAt: string | null; updatedBy: string | null } }) {
  const [text, setText] = useState(notes.text);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string | null>(notes.updatedAt);
  const saved = useRef(notes.text);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function save(value: string) {
    if (timer.current) clearTimeout(timer.current);
    if (value === saved.current) return;
    setState("saving");
    saveNotes(applicationId, value).then((result) => {
      if (!result.ok) {
        setState("error");
        return void toast.error(result.error);
      }
      saved.current = value;
      setSavedAt(result.savedAt);
      setState("saved");
    });
  }

  function change(value: string) {
    setText(value);
    setState("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(value), 800);
  }

  const status =
    state === "saving"
      ? "Saving…"
      : state === "error"
        ? "Not saved"
        : savedAt
          ? `Saved ${format(new Date(savedAt), "d MMM, HH:mm")}${state === "idle" && notes.updatedBy && savedAt === notes.updatedAt ? ` by ${notes.updatedBy}` : ""}`
          : "Saved as you type";

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="hiring-notes" className="sr-only">
        Notes
      </label>
      <Textarea
        id="hiring-notes"
        value={text}
        onChange={(event) => change(event.target.value)}
        onBlur={() => save(text)}
        rows={3}
        maxLength={20000}
        placeholder="Write a note for other admins…"
        className="min-h-20 resize-y px-2.5 py-2 text-[13px] leading-relaxed md:text-[13px]"
      />
      <span className={cn("text-[11px]", state === "error" ? "text-danger" : "text-muted-foreground")}>{status}</span>
    </div>
  );
}

/** Stage changes, imports and older notes: a quiet list under the notepad. */
export function HistoryList({ activity }: { activity: ActivityEntry[] }) {
  if (activity.length === 0) return null;
  return (
    <ol className="flex flex-col gap-2 border-t border-line pt-3">
      {activity.map((entry) => (
        <li key={entry.id} className="flex items-start gap-2 text-xs text-muted-foreground">
          <span
            className={cn("mt-1 size-1.5 shrink-0 rounded-full", entry.kind === "stage" ? STAGE_DOT[stageTone(entry.toStage ?? "")] : DOT_FOR_KIND[entry.kind])}
            aria-hidden
          />
          <span className={cn("min-w-0 flex-1 break-words", entry.kind === "note" && entry.actorName && "whitespace-pre-wrap text-foreground/80")}>
            {describe(entry)}
            {entry.kind === "note" && entry.actorName ? <span className="text-muted-foreground"> · {entry.actorName}</span> : null}
          </span>
          <span className="shrink-0 tabular-nums" title={format(new Date(entry.createdAt), "d MMM yyyy, HH:mm")}>
            {format(new Date(entry.createdAt), "d MMM")}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The moves made most often, one click each. */
export function QuickStage({ applicationId, stage, onChanged }: { applicationId: string; stage: Stage; onChanged?: (stage: Stage) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const move = (to: Stage, label: string) =>
    startTransition(async () => {
      const result = await setStage([applicationId], to);
      if (!result.ok) return void toast.error(result.error);
      toast.success(label);
      onChanged?.(to);
      router.refresh();
    });
  const actions: { to: Stage; label: string; done: string; variant: "default" | "outline" }[] = [
    { to: "shortlisted", label: "Shortlist", done: "Shortlisted.", variant: "outline" },
    { to: "interviewed", label: "Interviewed", done: "Marked as interviewed.", variant: "outline" },
    { to: "rejected", label: "Reject", done: "Rejected.", variant: "outline" },
  ];
  return (
    <div className="flex flex-wrap gap-1.5">
      {actions.map((action) => (
        <Button
          key={action.to}
          size="xs"
          variant={action.variant}
          disabled={pending || stage === action.to}
          onClick={() => move(action.to, action.done)}
          className={cn("h-7 px-2.5", action.to === "rejected" && "text-danger")}
        >
          {action.label}
        </Button>
      ))}
    </div>
  );
}
