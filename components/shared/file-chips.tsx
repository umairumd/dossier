"use client";

import { useEffect, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  X,
} from "lucide-react";
import { fileKind, formatBytes, type FileKind } from "@/lib/storage/rules";
import {
  FileViewer,
  prefetchFileLink,
  type FileViewerState,
  prefetchFileLinks,
  warmViewerFor,
} from "@/components/shared/file-viewer";
import { cn } from "@/lib/utils";

// Files shown as a row of chips. A click opens the file in the viewer; the
// link itself is the stable address (/api/files/<id>), so opening in a new
// tab still works and is checked every time.

const ICON: Record<FileKind, typeof FileText> = {
  image: ImageIcon,
  pdf: FileText,
  document: FileText,
  text: FileText,
  sheet: FileSpreadsheet,
  slides: Presentation,
};

export interface ChipFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export function FileChips({
  files,
  onRemove,
  className,
}: {
  files: ChipFile[];
  /** When given, each chip gets a remove button (while writing). */
  onRemove?: (file: ChipFile) => void;
  className?: string;
}) {
  const [viewing, setViewing] = useState<FileViewerState | null>(null);
  // Links for every file, in one request, as soon as they are on screen.
  const ids = files.map((file) => file.id).join(",");
  useEffect(() => {
    if (!ids) return;
    prefetchFileLinks(ids.split(","));
    warmViewerFor(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  if (files.length === 0) return null;
  return (
    <>
      <ul className={cn("flex flex-wrap gap-1.5", className)}>
        {files.map((file, index) => {
          const Icon = ICON[fileKind(file.contentType)];
          return (
            <li
              key={file.id}
              className="flex max-w-full items-center rounded-lg bg-fill-hover text-[13px] ring-1 ring-inset ring-edge"
            >
              <a
                href={`/api/files/${file.id}`}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => prefetchFileLink(file.id)}
                onFocus={() => prefetchFileLink(file.id)}
                onClick={(event) => {
                  // Cmd/Ctrl-click and middle-click still open a new tab.
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.button !== 0
                  )
                    return;
                  event.preventDefault();
                  setViewing({ files, index });
                }}
                className="flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Icon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatBytes(file.sizeBytes)}
                </span>
              </a>
              {onRemove ? (
                <button
                  type="button"
                  onClick={() => onRemove(file)}
                  aria-label={`Remove ${file.name}`}
                  className="mr-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-fill-active hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <FileViewer state={viewing} onChange={setViewing} />
    </>
  );
}
