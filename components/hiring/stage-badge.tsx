import { Badge } from "@/components/ui/badge";
import { stageLabel, stageTone, type StageTone } from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

// Stage colours come from the app's status colours, so a stage reads the
// same way everywhere (docs/design/PLAN.md "Colour").
const VARIANT: Record<StageTone, "info" | "success" | "warning" | "leave" | "danger" | "teal"> = {
  info: "info",
  ok: "success",
  warn: "warning",
  severe: "warning",
  leave: "leave",
  danger: "danger",
};

/** The dot colour for a stage, for bars and menus. */
export const STAGE_DOT: Record<StageTone, string> = {
  info: "bg-info",
  ok: "bg-ok",
  warn: "bg-warn",
  severe: "bg-severe",
  leave: "bg-leave",
  danger: "bg-danger",
};

export function StageBadge({ stage, className }: { stage: string; className?: string }) {
  const tone = stageTone(stage);
  return (
    <Badge variant={VARIANT[tone]} className={cn(tone === "severe" && "bg-severe/12 text-severe ring-severe/30", className)}>
      {stageLabel(stage)}
    </Badge>
  );
}
