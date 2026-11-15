"use client";

import { BriefcaseBusiness, ClockFading, House, MailCheck, UserRoundCheck, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// The facts shown beside a person's name, the same everywhere: one icon,
// one wording and one order. Only exceptions get a tag: full-time and
// on-site are the default and show nothing.
//
//   icons   dense rows (rosters, lists, the org chart). Each icon has a
//           tooltip and a screen-reader label, and can be focused, so a tap
//           on a phone shows what it means.
//   badges  cards, headers and popovers, where there is room for the word.

export type PersonTagKey = "manager" | "supervisor" | "remote" | "part_time" | "invited";

export const PERSON_TAGS: Record<PersonTagKey, { label: string; hint: string; icon: LucideIcon }> = {
  manager: { label: "Manager", hint: "Manages this department", icon: BriefcaseBusiness },
  supervisor: { label: "Supervisor", hint: "Supervises people on the team", icon: UserRoundCheck },
  remote: { label: "Remote", hint: "Works remotely", icon: House },
  part_time: { label: "Part-time", hint: "Works part-time", icon: ClockFading },
  invited: { label: "Invited", hint: "Invited, hasn't signed in yet", icon: MailCheck },
};

/** Always this order, whatever order the flags are passed in. */
export const PERSON_TAG_ORDER: PersonTagKey[] = ["manager", "supervisor", "remote", "part_time", "invited"];

export interface PersonTagFlags {
  manager?: boolean | null;
  supervisor?: boolean | null;
  remote?: boolean | null;
  partTime?: boolean | null;
  invited?: boolean | null;
}

function activeTags(flags: PersonTagFlags): PersonTagKey[] {
  const on: Record<PersonTagKey, boolean> = {
    manager: Boolean(flags.manager),
    supervisor: Boolean(flags.supervisor),
    remote: Boolean(flags.remote),
    part_time: Boolean(flags.partTime),
    invited: Boolean(flags.invited),
  };
  return PERSON_TAG_ORDER.filter((key) => on[key]);
}

export function PersonTags({
  variant = "icons",
  className,
  ...flags
}: PersonTagFlags & { variant?: "icons" | "badges"; className?: string }) {
  const tags = activeTags(flags);
  if (tags.length === 0) return null;

  if (variant === "badges") {
    return (
      <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
        {tags.map((key) => {
          const { label, icon: Icon } = PERSON_TAGS[key];
          return (
            <Badge key={key} variant="neutral">
              <Icon aria-hidden />
              {label}
            </Badge>
          );
        })}
      </span>
    );
  }

  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5", className)}>
      {tags.map((key) => {
        const { hint, icon: Icon } = PERSON_TAGS[key];
        return (
          <Tooltip key={key}>
            <TooltipTrigger asChild>
              <span
                role="img"
                aria-label={hint}
                tabIndex={0}
                // Above a row's full-width link, so hover and tap reach it.
                className="relative z-10 inline-flex shrink-0 rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-3.5" aria-hidden />
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>{hint}</p>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </span>
  );
}

/** What the icons mean, for the top of a list that uses them. */
export function PersonTagLegend({
  tags = PERSON_TAG_ORDER,
  className,
}: {
  tags?: PersonTagKey[];
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {tags.map((key) => {
        const { label, icon: Icon } = PERSON_TAGS[key];
        return (
          <li key={key} className="inline-flex items-center gap-1.5">
            <Icon className="size-3.5" aria-hidden />
            {label}
          </li>
        );
      })}
    </ul>
  );
}
