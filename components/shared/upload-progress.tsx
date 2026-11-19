"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { uploadFile } from "@/lib/storage/client";
import type { FileOwnerType } from "@/lib/storage/owners";
import type { StoredFile } from "@/lib/storage/files";
import { cn } from "@/lib/utils";

// Uploads with a progress bar per file, for every place that takes files.
//
//   const uploads = useUploads();
//   const results = await uploads.run("task", taskId, picked);
//   ...
//   <UploadProgressList uploads={uploads.list} />

export interface UploadInProgress {
  key: string;
  name: string;
  /** 0 to 1. */
  progress: number;
}

export type UploadOutcome = { file: File } & (
  { ok: true; stored: StoredFile } | { ok: false; error: string }
);

export function useUploads() {
  const [list, setList] = useState<UploadInProgress[]>([]);

  /** Uploads the files, three at a time; resolves with how each one went, in the order given. */
  const run = async (
    ownerType: FileOwnerType,
    ownerId: string | null,
    files: File[],
    options: { keepOriginal?: boolean } = {},
  ): Promise<UploadOutcome[]> => {
    const queued = files.map((file) => ({
      key: crypto.randomUUID(),
      name: file.name,
      progress: 0,
    }));
    setList((current) => [...current, ...queued]);
    // Three at a time: much quicker than one by one, without flooding a slow connection.
    const outcomes: UploadOutcome[] = new Array(files.length);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const index = next;
        next += 1;
        const file = files[index];
        const { key } = queued[index];
        const result = await uploadFile(ownerType, ownerId, file, {
          ...options,
          onProgress: (progress) =>
            setList((current) =>
              current.map((item) =>
                item.key === key ? { ...item, progress } : item,
              ),
            ),
        });
        setList((current) => current.filter((item) => item.key !== key));
        outcomes[index] = result.ok
          ? { file, ok: true, stored: result.file }
          : { file, ok: false, error: result.error };
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(3, files.length) }, worker),
    );
    return outcomes;
  };

  return { list, busy: list.length > 0, run };
}

export function UploadProgressList({
  uploads,
  className,
}: {
  uploads: UploadInProgress[];
  className?: string;
}) {
  if (uploads.length === 0) return null;
  return (
    <ul className={cn("flex flex-col gap-2", className)} aria-live="polite">
      {uploads.map((upload) => {
        const percent = Math.round(upload.progress * 100);
        const finishing = upload.progress >= 1;
        return (
          <li key={upload.key} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-center gap-1.5">
                <Loader2
                  className="size-3.5 shrink-0 animate-spin text-muted-foreground"
                  aria-hidden
                />
                <span className="truncate">{upload.name}</span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {finishing ? "Finishing…" : `${percent}%`}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`Uploading ${upload.name}`}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1 overflow-hidden rounded-full bg-fill-active"
            >
              <div
                className="h-full rounded-full bg-foreground/70 transition-[width] duration-150"
                style={{ width: `${percent}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
