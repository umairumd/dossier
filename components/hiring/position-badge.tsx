import { Badge } from "@/components/ui/badge";
import { POSITION_TYPES, type PositionType } from "@/lib/hiring/schema";

/** Each position's colour, from the app's status badges, so it reads the same in light and dark and everywhere it shows. */
export const POSITION_BADGE = { full_time: "info", internship: "leave", part_time: "warning" } as const satisfies Record<PositionType, "info" | "leave" | "warning">;

export function PositionBadge({ position, className }: { position: PositionType; className?: string }) {
  return (
    <Badge variant={POSITION_BADGE[position]} className={className}>
      {POSITION_TYPES[position]}
    </Badge>
  );
}
