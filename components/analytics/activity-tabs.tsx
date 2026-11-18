import Link from "next/link";
import { cn } from "@/lib/utils";

// Activity has three views for owners and admins: what people did, what the
// system did (emails, errors, sign-in links), and the files it stores. Same
// look as the Tabs list.
export function ActivityTabs({ current }: { current: "activity" | "system" | "files" }) {
  const tabs = [
    { key: "activity" as const, label: "Activity", href: "/activity" },
    { key: "system" as const, label: "System log", href: "/activity/system" },
    { key: "files" as const, label: "Files", href: "/activity/files" },
  ];
  return (
    <nav
      aria-label="Activity views"
      className="inline-flex h-9 w-fit items-center gap-0.5 rounded-lg bg-fill-hover p-[3px] ring-1 ring-inset ring-edge max-sm:flex max-sm:h-10 max-sm:w-full"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={cn(
            "inline-flex h-full items-center rounded-md px-3 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:flex-1 max-sm:justify-center",
            tab.key === current
              ? "bg-card font-medium text-foreground shadow-(--card-shadow)"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
