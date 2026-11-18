"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, FileText, Image as ImageIcon, Loader2, Paperclip, Presentation, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFileLink } from "@/lib/actions/files";
import { uploadFile } from "@/lib/storage/client";
import { ALLOWED_TYPES, MAX_FILE_BYTES, fileKind, formatBytes, type FileKind } from "@/lib/storage/rules";
import type { TaskFile } from "@/types/task";

// The files on a task: pictures show small, everything opens in a new tab.
// Anyone who can see the task can add files; whoever added one, or anyone
// who can edit the task, can remove it.

const MAX_FILES = 20;
const ACCEPT = Object.values(ALLOWED_TYPES)
  .flatMap((type) => type.extensions.map((extension) => `.${extension}`))
  .join(",");

const ICON: Record<FileKind, typeof FileText> = {
  image: ImageIcon,
  pdf: FileText,
  document: FileText,
  text: FileText,
  sheet: FileSpreadsheet,
  slides: Presentation,
};

export function TaskFiles({
  taskId,
  files,
  canAdd,
  onAdded,
  onRemove,
}: {
  taskId: string;
  files: TaskFile[];
  canAdd: boolean;
  /** Called with the ids of files that finished uploading. */
  onAdded: (fileIds: string[]) => void;
  onRemove: (file: TaskFile) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const room = MAX_FILES - files.length;

  const add = async (picked: File[]) => {
    if (picked.length === 0) return;
    if (picked.length > room) {
      toast.error(room <= 0 ? `A task can hold ${MAX_FILES} files. Remove one to add another.` : `There is room for ${room} more ${room === 1 ? "file" : "files"}.`);
      return;
    }
    setUploading(picked.map((file) => file.name));
    const done: string[] = [];
    // One at a time: steadier on a slow connection, and errors are per file.
    for (const file of picked) {
      const result = await uploadFile("task", taskId, file);
      if (result.ok) done.push(result.file.id);
      else toast.error(`${file.name}: ${result.error}`);
      setUploading((names) => names.filter((name) => name !== file.name));
    }
    setUploading([]);
    if (done.length > 0) onAdded(done);
  };

  const open = async (file: TaskFile) => {
    // Opened before the link is asked for, or Safari treats it as a pop-up.
    const tab = window.open("about:blank", "_blank");
    const result = await getFileLink(file.id);
    if (!result.ok) {
      tab?.close();
      toast.error(result.error);
      return;
    }
    if (tab) {
      tab.opener = null;
      tab.location.href = result.url;
    } else {
      window.location.assign(result.url);
    }
  };

  const busy = uploading.length > 0;

  return (
    <section
      className="flex flex-col gap-2"
      onDragOver={(event) => {
        if (!canAdd || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (!canAdd) return;
        event.preventDefault();
        setDragging(false);
        void add([...event.dataTransfer.files]);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="card-title">Files</h3>
        {canAdd ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Paperclip aria-hidden />}
            {busy ? "Uploading…" : "Add files"}
          </Button>
        ) : null}
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])];
            event.target.value = "";
            void add(picked);
          }}
        />
      </div>

      {files.length === 0 && !busy ? (
        <p
          className={
            dragging
              ? "rounded-lg border border-dashed border-ring bg-fill-hover px-3 py-3 text-sm text-foreground"
              : "text-sm text-muted-foreground"
          }
        >
          {dragging
            ? "Drop to add"
            : canAdd
              ? `No files yet. Add pictures, PDFs or documents, up to ${formatBytes(MAX_FILE_BYTES)} each.`
              : "No files."}
        </p>
      ) : (
        <ul
          className={
            dragging ? "flex flex-col rounded-lg outline-1 outline-dashed outline-ring" : "flex flex-col"
          }
        >
          {files.map((file) => {
            const Icon = ICON[fileKind(file.contentType)];
            return (
              <li key={file.id} className="group -mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-fill-hover">
                <button
                  type="button"
                  onClick={() => open(file)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {file.previewUrl ? (
                    // A signed link to a private bucket: next/image cannot fetch it.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={file.previewUrl}
                      alt=""
                      loading="lazy"
                      className="size-9 shrink-0 rounded-md bg-fill-active object-cover ring-1 ring-inset ring-edge"
                    />
                  ) : (
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-fill-active text-muted-foreground">
                      <Icon className="size-4" aria-hidden />
                    </span>
                  )}
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm">{file.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {formatBytes(file.sizeBytes)} · {file.addedBy ?? "Former employee"} ·{" "}
                      {new Date(file.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </span>
                </button>
                {file.canRemove ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-100"
                    onClick={() => onRemove(file)}
                    aria-label={`Remove ${file.name}`}
                    title="Remove"
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
          {uploading.map((name) => (
            <li key={`uploading-${name}`} className="-mx-2 flex items-center gap-2.5 px-2 py-1.5 text-sm text-muted-foreground">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-fill-active">
                <Loader2 className="size-4 animate-spin" aria-hidden />
              </span>
              <span className="truncate">{name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
