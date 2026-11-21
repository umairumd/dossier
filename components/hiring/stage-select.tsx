"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STAGE_DOT } from "@/components/hiring/stage-badge";
import { setStage } from "@/lib/actions/admin/hiring";
import { STAGES, type Stage } from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

// Change an applicant's stage in place: in the table row (like a Notion
// status cell) and on the applicant's page. Changes show at once and roll
// back if saving fails.
export function StageSelect({
  applicationId,
  stage,
  size = "sm",
  className,
  onChanged,
}: {
  applicationId: string;
  stage: Stage;
  size?: "sm" | "default";
  className?: string;
  onChanged?: (stage: Stage) => void;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState<Stage>(stage);
  const [pending, startTransition] = useTransition();

  function pick(next: string) {
    const value = next as Stage;
    if (value === current) return;
    const before = current;
    setCurrent(value);
    onChanged?.(value);
    startTransition(async () => {
      const result = await setStage([applicationId], value);
      if (!result.ok) {
        setCurrent(before);
        onChanged?.(before);
        return void toast.error(result.error);
      }
      router.refresh();
    });
  }

  return (
    <Select value={current} onValueChange={pick} disabled={pending}>
      <SelectTrigger size={size} aria-label="Stage" className={cn("min-w-36 gap-2", className)}>
        {/* The chosen item's dot and label show here. */}
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STAGES.map((item) => (
          <SelectItem key={item.key} value={item.key}>
            <span className={cn("size-2 shrink-0 rounded-full", STAGE_DOT[item.tone])} aria-hidden />
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
