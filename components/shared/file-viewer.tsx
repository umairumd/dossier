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
import { getFileLink, getFileLinks } from "@/lib/actions/files";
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
  /** A small preview of a picture, when the page already has one. */
  previewUrl?: string | null;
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

/** Small previews of pictures, by file id, as they become known. */
const previews = new Map<string, string>();

/**
 * Links for every file a page shows, in one request, as soon as the files
 * appear: by the time someone clicks, the link is already here.
 */
export function prefetchFileLinks(fileIds: string[]) {
  const wanted = fileIds
    .filter((id) => {
      const hit = links.get(`${id}:view`);
      return !hit || Date.now() - hit.at >= LINK_REUSE_MS;
    })
    .slice(0, 50);
  if (wanted.length === 0) return;
  const batch = getFileLinks(wanted).catch(
    () => ({}) as Awaited<ReturnType<typeof getFileLinks>>,
  );
  const at = Date.now();
  for (const id of wanted) {
    links.set(`${id}:view`, {
      at,
      result: batch.then((found) => {
        const entry = found[id];
        if (!entry) {
          links.delete(`${id}:view`);
          return { ok: false as const, error: "That file isn't available." };
        }
        if (entry.previewUrl) previews.set(id, entry.previewUrl);
        return { ok: true as const, url: entry.url };
      }),
    });
  }
}

/** Starts loading the Word or spreadsheet reader as soon as such a file is on the page. */
export function warmViewerFor(files: { contentType: string }[]) {
  if (files.some((file) => file.contentType === DOCX_TYPE))
    void import("docx-preview");
  if (
    files.some(
      (file) =>
        file.contentType === XLSX_TYPE || file.contentType === "text/csv",
    )
  ) {
    void import("@/lib/storage/sheets");
  }
}

/** Prepares a file so it opens instantly: its link, and for a picture the picture itself. */
function prepare(file: ViewerFile, resolve: ResolveLink) {
  if (kindOf(file.contentType) === "none") return;
  void cachedLink(resolve, file.id, "view").then((result) => {
    if (result.ok && isImageType(file.contentType)) {
      const image = new Image();
      image.src = result.url;
    }
  });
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

  // Get the files either side ready while this one is looked at.
  useEffect(() => {
    if (!state || count < 2) return;
    const timer = setTimeout(() => {
      prepare(state.files[(state.index + 1) % count], resolveLink);
      prepare(state.files[(state.index - 1 + count) % count], resolveLink);
    }, 300);
    return () => clearTimeout(timer);
  }, [state, count, resolveLink]);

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
                kind === "image" &&
                (file.previewUrl ?? previews.get(file.id)) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={(file.previewUrl ?? previews.get(file.id))!}
                    alt=""
                    className="max-h-full max-w-full object-contain blur-sm"
                  />
                ) : (
                  <Loader2
                    className="size-5 animate-spin text-muted-foreground"
                    aria-label="Loading"
                  />
                )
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
                <ProgressiveImage
                  key={file.id}
                  src={current.url!}
                  preview={file.previewUrl ?? previews.get(file.id) ?? null}
                  alt={file.name}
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

/**
 * The small preview straight away, sharpened into the full picture as soon
 * as it has loaded.
 */
function ProgressiveImage({
  src,
  preview,
  alt,
}: {
  src: string;
  preview: string | null;
  alt: string;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="relative flex size-full items-center justify-center">
      {preview && !loaded ? (
        // A signed link to a private bucket: next/image cannot fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt=""
          aria-hidden
          className="absolute max-h-full max-w-full object-contain blur-sm"
        />
      ) : null}
      {!preview && !loaded ? (
        <Loader2
          className="absolute size-5 animate-spin text-muted-foreground"
          aria-label="Loading"
        />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        onLoad={() => setLoaded(true)}
        className={`relative max-h-full max-w-full object-contain transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
