"use client";

import { MemberAvatar } from "@/components/shared/member-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Person = { id: string; full_name: string; avatar: unknown | null };

/**
 * Up to three faces, then a "+N" circle. Hovering (or focusing) the stack
 * lists the whole crew, so a long crew never widens the row.
 */
export function CrewStack({ crew, max = 3 }: { crew: Person[]; max?: number }) {
  if (crew.length === 0) return <span className="text-[13px] text-muted-foreground">Unassigned</span>;
  const shown = crew.slice(0, max);
  const more = crew.length - shown.length;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="relative z-10 inline-flex items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50" aria-label={`Crew: ${crew.map((m) => m.full_name).join(", ")}`}>
          {shown.map((m, i) => (
            <span key={m.id} className={i ? "-ml-1.5" : undefined}>
              <MemberAvatar userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" />
            </span>
          ))}
          {more > 0 ? (
            <span className="-ml-1.5 grid size-7 place-items-center rounded-full bg-fill-active text-[11px] font-medium text-foreground ring-2 ring-card tabular-nums">+{more}</span>
          ) : null}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="flex flex-col gap-1.5 py-2">
        {crew.map((m) => (
          <span key={m.id} className="flex items-center gap-2">
            <MemberAvatar userId={m.id} name={m.full_name} avatar={m.avatar} size="xs" />
            <span>{m.full_name}</span>
          </span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
