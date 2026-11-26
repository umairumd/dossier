"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type PageTab = { key: string; label: string; href: string };

/**
 * The views of one section (Reports, People, Organization), as links. The
 * selected one is the longest href the address starts with, so the row can
 * live in the section's layout and stay put while a tab loads. A tab that
 * was clicked brightens at once, before the address changes. Same look as
 * the Tabs list; on phones the row stretches edge to edge and scrolls when
 * it must, with the chosen tab brought into view.
 */
export function PageTabs({ tabs, label }: { tabs: PageTab[]; label: string }) {
  const pathname = usePathname();
  const current = tabs
    .filter((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  // On a phone a long row scrolls sideways; the chosen tab is brought into view.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const selected = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (selected && nav.current && nav.current.scrollWidth > nav.current.clientWidth) {
      selected.scrollIntoView({ block: "nearest", inline: "center" });
    }
  }, [current]);
  if (tabs.length < 2) return null;
  return (
    <nav
      ref={nav}
      aria-label={label}
      className="inline-flex h-9 w-fit items-center gap-0.5 rounded-lg bg-fill-hover p-[3px] ring-1 ring-inset ring-edge max-sm:flex max-sm:h-10 max-sm:w-full max-sm:snap-x max-sm:overflow-x-auto max-sm:[scrollbar-width:none]"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab === current ? "page" : undefined}
          className={cn(
            "inline-flex h-full shrink-0 snap-center items-center whitespace-nowrap rounded-md px-3 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:flex-1 max-sm:justify-center",
            tab === current
              ? "bg-card font-medium text-foreground shadow-(--card-shadow)"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <TabLabel>{tab.label}</TabLabel>
        </Link>
      ))}
    </nav>
  );
}

function TabLabel({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return <span className={cn(pending && "text-foreground")}>{children}</span>;
}
