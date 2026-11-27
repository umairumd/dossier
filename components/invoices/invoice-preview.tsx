"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InvoiceInput } from "@/lib/clients/invoice-input";
import { cn } from "@/lib/utils";

/** Each page of the PDF as a PNG, about 900 px wide (sharp on retina at rail size). */
async function drawPages(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: bytes });
  const doc = await task.promise;
  const out: string[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 900 / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    out.push(canvas.toDataURL("image/png"));
  }
  await task.destroy();
  return out;
}

/** What the preview shows: the unsaved editor (POSTed) or a saved invoice by id. */
export type PreviewSource = { kind: "draft"; invoiceId?: string; input: InvoiceInput } | { kind: "saved"; invoiceId: string };

/**
 * The real invoice PDF, rendered by the server from what is on screen and
 * shown at A4 proportions. Redraws half a second after typing stops; the
 * last good picture stays while the next one is made.
 */
export function InvoicePreview({ source, className }: { source: PreviewSource; className?: string }) {
  // The PDF is drawn to pictures with pdf.js: exact, edge to edge, and the
  // old pictures stay on screen until the new ones are ready.
  const [url, setUrl] = useState<string | null>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const key = JSON.stringify(source);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const parsed = JSON.parse(key) as PreviewSource;
        const response =
          parsed.kind === "saved"
            ? await fetch(`/api/exports/invoice?id=${parsed.invoiceId}&inline=1`, { signal: controller.signal })
            : await fetch("/api/exports/invoice/preview", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ invoiceId: parsed.invoiceId, input: parsed.input }),
                signal: controller.signal,
              });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          setError(body?.error ?? "The preview couldn't be made.");
          setLoading(false);
          return;
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const drawn = await drawPages(bytes.slice());
        if (controller.signal.aborted) return;
        const next = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        if (current.current) URL.revokeObjectURL(current.current);
        current.current = next;
        setUrl(next);
        setPages(drawn);
        setError(null);
        setLoading(false);
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setError("The preview couldn't be made.");
          setLoading(false);
        }
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  useEffect(() => () => {
    if (current.current) URL.revokeObjectURL(current.current);
  }, []);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13px] font-medium">
          Preview
        </p>
        {url ? (
          <Button variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" asChild>
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink data-icon="inline-start" />
              Full size
            </a>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" disabled>
            <ExternalLink data-icon="inline-start" />
            Full size
          </Button>
        )}
      </div>
      {/* Phones get the Full size button only: the pictures are too small to read there. */}
      <div className="relative flex max-h-[calc(100dvh-12rem)] flex-col gap-3 overflow-y-auto rounded-lg max-sm:hidden">
        {pages.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- a picture drawn here, not a file to optimise
          <img
            key={i}
            src={src}
            alt={i === 0 ? "Invoice preview" : `Invoice preview, page ${i + 1}`}
            className={cn("block aspect-[595/842] w-full rounded-lg border bg-white shadow-sm transition-opacity", loading && "opacity-70")}
          />
        ))}
        {loading && pages.length > 0 && !error ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[595/842] items-center justify-center">
            <span className="rounded-full bg-background/80 p-2 shadow-sm"><Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Updating" /></span>
          </div>
        ) : null}
        {pages.length === 0 || error ? (
          <div className={cn("flex aspect-[595/842] w-full flex-col items-center justify-center gap-2 rounded-lg border bg-muted p-6 text-center text-sm text-muted-foreground", pages.length > 0 && "absolute inset-x-0 top-0")}>
            {error ? (
              <>
                <FileText className="size-5" />
                {error}
              </>
            ) : (
              <Loader2 className="size-5 animate-spin" />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
