"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getFileLink } from "@/lib/actions/files";
import {
  DOCX_TYPE,
  DocxView,
  SheetView,
  XLSX_TYPE,
} from "@/components/shared/file-renderers";
import { formatBytes, isImageType } from "@/lib/storage/rules";

// Opens files inside Dossier instead of downloading them. Pictures and PDFs
// show as the browser draws them; Word (.docx), Excel (.xlsx) and CSV are
// read and drawn here, in the browser, so nothing goes to an outside viewer.
// PowerPoint and the old .doc / .xls / .ppt formats offer Download. Every
// file can be downloaded.
//
//   const [viewing, setViewing] = useState<FileViewerState | null>(null);
//   <FileViewer state={viewing} onChange={setViewing} />
//   setViewing({ files, index: 2 })

export interface ViewerFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export interface FileViewerState {
  files: ViewerFile[];
  index: number;
}

type LinkResult = { ok: true; url: string } | { ok: false; error: string };
export type ResolveLink = (
  fileId: string,
  mode: "view" | "download",
) => Promise<LinkResult>;

// Links last five minutes; one asked for in the last four is used again, so
// opening a file twice, or one already hovered, needs no trip to the server.
const LINK_REUSE_MS = 4 * 60 * 1000;
const links = new Map<string, { at: number; result: Promise<LinkResult> }>();

function cachedLink(
  resolve: ResolveLink,
  fileId: string,
  mode: "view" | "download",
): Promise<LinkResult> {
  const key = `${fileId}:${mode}`;
  const hit = links.get(key);
  if (hit && Date.now() - hit.at < LINK_REUSE_MS) return hit.result;
  const result = resolve(fileId, mode).then((value) => {
    if (!value.ok) links.delete(key);
    return value;
  });
  links.set(key, { at: Date.now(), result });
  return result;
}

/** Asks for a file's link ahead of a click (on hover), so it opens at once. */
export function prefetchFileLink(
  fileId: string,
  resolve: ResolveLink = getFileLink,
) {
  void cachedLink(resolve, fileId, "view");
}

type Kind = "image" | "pdf" | "text" | "csv" | "docx" | "xlsx" | "none";

function kindOf(contentType: string): Kind {
  if (isImageType(contentType)) return "image";
  if (contentType === "application/pdf") return "pdf";
  if (contentType === "text/plain") return "text";
  if (contentType === "text/csv") return "csv";
  if (contentType === DOCX_TYPE) return "docx";
  if (contentType === XLSX_TYPE) return "xlsx";
  return "none";
}

/** Most text shown in the window; past this, download it. */
const MAX_TEXT_CHARS = 200_000;

export function FileViewer({
  state,
  onChange,
  resolveLink = getFileLink,
}: {
  state: FileViewerState | null;
  onChange: (state: FileViewerState | null) => void;
  /** How to get a link; owners and admins on the Files page use their own. */
  resolveLink?: ResolveLink;
}) {
  const file = state ? state.files[state.index] : null;
  const count = state?.files.length ?? 0;
  const [loaded, setLoaded] = useState<{
    id: string;
    url?: string;
    text?: string;
    error?: string;
  } | null>(null);

  // Fetch a fresh link for the file being shown.
  useEffect(() => {
    if (!file || kindOf(file.contentType) === "none") return;
    let live = true;
    void (async () => {
      const result = await cachedLink(resolveLink, file.id, "view");
      if (!live) return;
      if (!result.ok) {
        setLoaded({ id: file.id, error: result.error });
        return;
      }
      if (kindOf(file.contentType) === "text") {
        try {
          const response = await fetch(result.url);
          const body = await response.text();
          if (live)
            setLoaded({
              id: file.id,
              url: result.url,
              text: body.slice(0, MAX_TEXT_CHARS),
            });
        } catch {
          if (live)
            setLoaded({
              id: file.id,
              error: "Couldn't open this file. Download it instead.",
            });
        }
        return;
      }
      setLoaded({ id: file.id, url: result.url });
    })();
    return () => {
      live = false;
    };
  }, [file, resolveLink]);

  const go = (step: number) => {
    if (!state || count < 2) return;
    onChange({ ...state, index: (state.index + step + count) % count });
  };

  useEffect(() => {
    if (!state || count < 2) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight")
        onChange({ ...state, index: (state.index + 1) % count });
      if (event.key === "ArrowLeft")
        onChange({ ...state, index: (state.index - 1 + count) % count });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, count, onChange]);

  const download = async () => {
    if (!file) return;
    const result = await cachedLink(resolveLink, file.id, "download");
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    // The link answers with "save as", so the page stays where it is.
    window.location.assign(result.url);
  };

  const current = file && loaded?.id === file.id ? loaded : null;
  const kind = file ? kindOf(file.contentType) : "none";
  const viewable = kind !== "none";
  const fileId = file?.id;
  const failed = useCallback(() => {
    if (fileId)
      setLoaded({
        id: fileId,
        error: "This file couldn't be shown here. Download it to open it.",
      });
  }, [fileId]);

  return (
    <Dialog
      open={Boolean(state)}
      onOpenChange={(open) => (open ? null : onChange(null))}
    >
      <DialogContent
        showCloseButton={false}
        className="h-[calc(100dvh-2rem)] max-w-5xl gap-0 overflow-hidden sm:h-[calc(100dvh-4rem)]"
      >
        {file ? (
          <>
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col">
                <DialogTitle className="truncate text-sm font-medium">
                  {file.name}
                </DialogTitle>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatBytes(file.sizeBytes)}
                  {count > 1 ? ` · ${state!.index + 1} of ${count}` : ""}
                </span>
              </div>
              {count > 1 ? (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => go(-1)}
                    aria-label="Previous file"
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => go(1)}
                    aria-label="Next file"
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </>
              ) : null}
              <Button variant="outline" size="sm" onClick={download}>
                <Download aria-hidden />
                <span className="max-sm:hidden">Download</span>
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onChange(null)}
                aria-label="Close"
              >
                <X aria-hidden />
              </Button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-fill-subtle">
              {!viewable ? (
                <div className="flex max-w-sm flex-col items-center gap-3 p-6 text-center">
                  <span className="flex size-12 items-center justify-center rounded-xl bg-fill-active text-muted-foreground">
                    <FileText className="size-5" aria-hidden />
                  </span>
                  <p className="text-sm font-medium">
                    This file can&apos;t be shown here
                  </p>
                  <p className="text-sm text-muted-foreground">
                    PowerPoint files and the older .doc, .xls and .ppt formats
                    open in their own apps. Download it to open it.
                  </p>
                  <Button onClick={download}>
                    <Download aria-hidden />
                    Download
                  </Button>
                </div>
              ) : !current ? (
                <Loader2
                  className="size-5 animate-spin text-muted-foreground"
                  aria-label="Loading"
                />
              ) : current.error ? (
                <p className="p-6 text-sm text-muted-foreground">
                  {current.error}
                </p>
              ) : kind === "docx" ? (
                <DocxView
                  key={current.url}
                  url={current.url!}
                  onError={failed}
                />
              ) : kind === "xlsx" || kind === "csv" ? (
                <SheetView
                  key={current.url}
                  url={current.url!}
                  kind={kind}
                  onError={failed}
                />
              ) : kind === "image" ? (
                // A signed link to a private bucket: next/image cannot fetch it.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={current.url}
                  alt={file.name}
                  className="max-h-full max-w-full object-contain"
                />
              ) : kind === "pdf" ? (
                <iframe
                  src={current.url}
                  title={file.name}
                  className="size-full border-0 bg-white"
                />
              ) : (
                <pre className="size-full overflow-auto p-4 text-[13px] leading-relaxed whitespace-pre-wrap">
                  {current.text}
                </pre>
              )}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
