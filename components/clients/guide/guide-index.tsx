"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

export type GuideIndexItem = { id: string; label: string; done: boolean; count?: number; locked?: boolean };

/**
 * One column of sections with an index beside it (on phones, a row of
 * chips at the top). The index marks what's still empty and follows the
 * section in view.
 */
export function GuideIndex({ items, children }: { items: GuideIndexItem[]; children: ReactNode }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const targets = items.map((i) => document.getElementById(i.id)).filter((el): el is HTMLElement => Boolean(el));
    if (!targets.length) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (seen) setActive(seen.target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    for (const el of targets) watcher.observe(el);
    return () => watcher.disconnect();
  }, [items]);

  const link = (item: GuideIndexItem, compact = false) => (
    <a
      key={item.id}
      href={`#${item.id}`}
      onClick={() => setActive(item.id)}
      className={cn(
        "flex items-center gap-2 rounded-md text-[13px] transition-colors",
        compact ? "h-8 shrink-0 px-2.5 ring-1 ring-inset ring-edge" : "h-8 px-2.5",
        active === item.id ? "bg-fill-active text-foreground" : "text-muted-foreground hover:bg-fill-hover hover:text-foreground",
      )}
    >
      {item.locked ? (
        <Lock className="size-3 shrink-0" aria-hidden />
      ) : (
        <span className={cn("size-1.5 shrink-0 rounded-full", item.done ? "bg-ok" : "border border-dashed border-line-strong bg-transparent")} aria-label={item.done ? "Filled" : "Empty"} />
      )}
      <span className="truncate">{item.label}</span>
      {item.count ? <span className="ml-auto tabular-nums text-xs text-muted-foreground">{item.count}</span> : null}
    </a>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label="Guide sections" className="sticky top-16 z-10 -mx-1 flex gap-1.5 overflow-x-auto bg-background/90 px-1 py-1 backdrop-blur lg:top-20 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <span className="contents lg:hidden">{items.map((i) => link(i, true))}</span>
        <span className="hidden lg:contents">{items.map((i) => link(i))}</span>
      </nav>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}
