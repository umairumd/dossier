import Link from "next/link";
import { cn } from "@/lib/utils";

/** A small switch between views inside one tab (Invoices | Proposals, Timeline | Feedback). */
export function SubTabs({ items, label }: { items: { key: string; label: React.ReactNode; href: string; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="inline-flex self-start rounded-lg p-0.5 ring-1 ring-inset ring-edge">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          scroll={false}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] transition-colors",
            item.active ? "bg-fill-active text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
