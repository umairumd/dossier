"use client";

import { useRouter, usePathname } from "next/navigation";
import { LayoutGrid, ListTree } from "lucide-react";
import { cn } from "@/lib/utils";

export type GuideLayout = "grid" | "index";

/** Remembered for next time, so the server opens the Guide the same way. */
function remember(layout: GuideLayout) {
  document.cookie = `guide_layout=${layout}; path=/; max-age=31536000; samesite=lax`;
}

/** Grid or index; the choice is remembered for next time. */
export function GuideLayoutSwitch({ value, className }: { value: GuideLayout; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const pick = (next: GuideLayout) => {
    remember(next);
    router.replace(`${pathname}?layout=${next}`, { scroll: false });
  };
  return (
    <div role="radiogroup" aria-label="Layout" className={cn("inline-flex rounded-lg p-0.5 ring-1 ring-inset ring-edge", className)}>
      {([
        { key: "grid", label: "Grid", icon: LayoutGrid },
        { key: "index", label: "Index", icon: ListTree },
      ] as const).map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => pick(key)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors",
            value === key ? "bg-fill-active text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}
