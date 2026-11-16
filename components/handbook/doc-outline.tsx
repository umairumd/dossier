"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, List } from "lucide-react";
import { cn } from "@/lib/utils";

// "On this page" for a handbook document. On a wide screen it stays beside
// the text while the page scrolls, marks the section being read, and scrolls
// by itself when the list is taller than the screen. On smaller screens the
// same list folds into a bar at the top of the document.

export type OutlineItem = { id: string; text: string };

/** The section whose heading was the last to pass the top of the reading area. */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);

  useEffect(() => {
    const headings = ids
      .map((id) => document.getElementById(id))
      .filter((node): node is HTMLElement => node !== null);
    if (headings.length === 0) return;

    // The page scrolls inside the app's panel on desktop and in the window on
    // a phone: find the panel, and listen to both. They are cheap.
    const scroller = scrollParent(headings[0]);
    let frame = 0;
    const measure = () => {
      frame = 0;
      // A heading counts once it is within the top third of the screen.
      const line = Math.max(120, window.innerHeight * 0.3);
      let current = headings[0].id;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= line) current = heading.id;
        else break;
      }
      // At the very end the last sections may be too short to reach the line.
      const box = scroller ?? document.documentElement;
      const atEnd =
        scroller && scroller.scrollHeight > scroller.clientHeight
          ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
          : window.innerHeight + window.scrollY >= box.scrollHeight - 4;
      if (atEnd) current = headings[headings.length - 1].id;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      scroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids]);

  return active;
}

/** The nearest ancestor that scrolls, or null when the window does. */
function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}

function go(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  window.history.replaceState(window.history.state, "", `#${id}`);
}

/** The list beside the document on a wide screen. */
export function DocOutline({ items }: { items: OutlineItem[] }) {
  const ids = useStableIds(items);
  const active = useActiveSection(ids);
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the marked section in view inside the list when the list scrolls.
  useEffect(() => {
    if (!active) return;
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>(`[data-outline="${CSS.escape(active)}"]`);
    if (!list || !link) return;
    const top = link.offsetTop;
    const bottom = top + link.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top - 8;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 8;
  }, [active]);

  const position = Math.max(0, ids.indexOf(active ?? ""));

  return (
    <nav aria-label="On this page" className="hidden xl:block">
      <div className="sticky top-[4.5rem] flex max-h-[calc(100svh-9rem)] flex-col gap-2">
        <p className="flex items-baseline justify-between gap-2 text-[13px] font-medium">
          On this page
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            {position + 1} of {items.length}
          </span>
        </p>
        <ul
          ref={listRef}
          className="relative flex min-h-0 flex-col gap-0.5 overflow-y-auto border-l border-line pr-1 [scrollbar-width:thin]"
        >
          {items.map((item) => {
            const on = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  data-outline={item.id}
                  aria-current={on ? "location" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    go(item.id);
                  }}
                  className={cn(
                    "-ml-px block border-l py-1 pl-3 text-[13px] leading-snug transition-colors",
                    on
                      ? "border-foreground font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                  )}
                >
                  {item.text}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

/** The same list as a bar that opens, for screens too narrow for the side list. */
export function DocOutlineBar({ items }: { items: OutlineItem[] }) {
  const ids = useStableIds(items);
  const active = useActiveSection(ids);
  const [open, setOpen] = useState(false);
  const current = items.find((item) => item.id === active) ?? items[0];

  return (
    <nav
      aria-label="On this page"
      className="sticky top-16 z-10 rounded-xl bg-card ring-1 ring-inset ring-edge shadow-(--card-shadow) xl:hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-[13px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <List className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          <span className="text-muted-foreground">On this page · </span>
          <span className="font-medium">{current?.text}</span>
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open ? (
        <ul className="flex max-h-[50svh] flex-col overflow-y-auto border-t border-line p-1.5">
          {items.map((item) => {
            const on = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={on ? "location" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    setOpen(false);
                    go(item.id);
                  }}
                  className={cn(
                    "block rounded-md px-2.5 py-2 text-[13px]",
                    on ? "bg-fill-active font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.text}
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
    </nav>
  );
}

/** The ids as one stable array, so the scroll listener is set up once. */
function useStableIds(items: OutlineItem[]): string[] {
  const key = items.map((item) => item.id).join("\n");
  const [ids, setIds] = useState(() => items.map((item) => item.id));
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    setIds(items.map((item) => item.id));
  }
  return ids;
}
