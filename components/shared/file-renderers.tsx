"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SheetTable } from "@/lib/storage/sheets";

// Word and spreadsheet files drawn inside Dossier, in the browser. The file
// is fetched from its short-lived link and read here; nothing is sent to an
// outside viewer.

export const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Links in a document only open web pages or email, in a new tab. */
function tidyLinks(root: HTMLElement) {
  for (const link of Array.from(root.querySelectorAll("a"))) {
    const href = link.getAttribute("href") ?? "";
    if (/^(https?:|mailto:|#)/i.test(href)) {
      if (!href.startsWith("#")) {
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
      }
    } else {
      link.removeAttribute("href");
    }
  }
  for (const element of Array.from(root.querySelectorAll("*"))) {
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name.startsWith("on"))
        element.removeAttribute(attribute.name);
    }
  }
}

export function DocxView({
  url,
  onError,
}: {
  url: string;
  onError: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [{ renderAsync }, response] = await Promise.all([
          import("docx-preview"),
          fetch(url),
        ]);
        if (!response.ok) throw new Error("fetch");
        const data = await response.arrayBuffer();
        if (!live || !container.current) return;
        await renderAsync(data, container.current, undefined, {
          className: "docx",
          inWrapper: true,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
        });
        if (!live || !container.current) return;
        tidyLinks(container.current);
        setReady(true);
      } catch {
        if (live) onError();
      }
    })();
    return () => {
      live = false;
    };
  }, [url, onError]);

  return (
    <div className="relative size-full overflow-auto">
      {!ready ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2
            className="size-5 animate-spin text-muted-foreground"
            aria-label="Loading"
          />
        </div>
      ) : null}
      {/* docx-preview draws white pages on a grey wrapper, like a word processor. */}
      <div
        ref={container}
        className={cn(
          "min-h-full [&_.docx-wrapper]:bg-transparent",
          !ready && "invisible",
        )}
      />
    </div>
  );
}

export function SheetView({
  url,
  kind,
  onError,
}: {
  url: string;
  kind: "xlsx" | "csv";
  onError: () => void;
}) {
  const [sheets, setSheets] = useState<SheetTable[] | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [{ readXlsx, readCsv }, response] = await Promise.all([
          import("@/lib/storage/sheets"),
          fetch(url),
        ]);
        if (!response.ok) throw new Error("fetch");
        const result =
          kind === "xlsx"
            ? readXlsx(new Uint8Array(await response.arrayBuffer()))
            : [readCsv(await response.text())];
        if (live) setSheets(result);
      } catch {
        if (live) onError();
      }
    })();
    return () => {
      live = false;
    };
  }, [url, kind, onError]);

  if (!sheets)
    return (
      <Loader2
        className="size-5 animate-spin text-muted-foreground"
        aria-label="Loading"
      />
    );
  const sheet = sheets[Math.min(active, sheets.length - 1)];
  const width = Math.max(1, ...sheet.rows.map((row) => row.length));
  const letter = (index: number) => {
    let name = "";
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
      name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    return name;
  };

  return (
    <div className="flex size-full flex-col">
      <div className="min-h-0 flex-1 overflow-auto bg-card">
        <table className="border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-20 min-w-10 border-r border-b border-line bg-fill-hover" />
              {Array.from({ length: width }, (_, index) => (
                <th
                  key={index}
                  className="sticky top-0 z-10 min-w-24 border-r border-b border-line bg-fill-hover px-2 py-1 text-center text-xs font-medium text-muted-foreground"
                >
                  {letter(index)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th className="sticky left-0 z-10 border-r border-b border-line bg-fill-hover px-2 py-1 text-right text-xs font-medium text-muted-foreground tabular-nums">
                  {rowIndex + 1}
                </th>
                {Array.from({ length: width }, (_, colIndex) => {
                  const value = row[colIndex] ?? "";
                  return (
                    <td
                      key={colIndex}
                      className={cn(
                        "max-w-80 truncate border-r border-b border-line px-2 py-1",
                        /^-?[\d,.]+%?$/.test(value) &&
                          "text-right tabular-nums",
                      )}
                      title={value.length > 40 ? value : undefined}
                    >
                      {value}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sheets.length > 1 || sheet.truncated || kind === "xlsx" ? (
        <div className="flex items-center gap-1 overflow-x-auto border-t border-line px-2 py-1.5">
          {sheets.length > 1
            ? sheets.map((item, index) => (
                <button
                  key={item.name + index}
                  type="button"
                  onClick={() => setActive(index)}
                  className={cn(
                    "shrink-0 rounded-md px-2.5 py-1 text-xs",
                    index === active
                      ? "bg-fill-active font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.name}
                </button>
              ))
            : null}
          {sheet.truncated || kind === "xlsx" ? (
            <span className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground">
              {sheet.truncated ? "Showing the first rows and columns. " : ""}
              {kind === "xlsx" ? "Formatting isn't shown. Download to see the original." : "Download for all of it."}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
