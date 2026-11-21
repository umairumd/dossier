"use client";

import { useState, useTransition } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { starApplications } from "@/lib/actions/admin/hiring";
import { cn } from "@/lib/utils";

/** The applicant's star: on in one click, shows at once, rolls back if saving fails. */
export function StarButton({
  applicationId,
  starred,
  onChange,
  size = "sm",
  className,
}: {
  applicationId: string;
  starred: boolean;
  onChange?: (starred: boolean) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const [on, setOn] = useState(starred);
  const [, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    onChange?.(next);
    startTransition(async () => {
      const result = await starApplications([applicationId], next);
      if (!result.ok) {
        setOn(!next);
        onChange?.(!next);
        toast.error(result.error);
      }
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? "Remove star" : "Star"}
      title={on ? "Starred · click to remove" : "Star"}
      className={cn(
        "relative z-10 inline-flex shrink-0 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        size === "sm" ? "size-7" : "size-8",
        on ? "text-warn" : "text-muted-foreground/40 hover:text-muted-foreground",
        className,
      )}
    >
      <Star className={cn(size === "sm" ? "size-4" : "size-[18px]", on && "fill-current")} />
    </button>
  );
}
