import type { ReactNode } from "react";
import {
  BuddyScene,
  type BuddySceneName,
} from "@/components/shared/buddy-scene";
import { cn } from "@/lib/utils";

type EmptyIllustration =
  | "reports"
  | "team"
  | "departments"
  | "employees"
  | "invitations"
  | "search"
  | "submitted";

// Every named illustration is the person's own buddy beside a prop, so empty
// screens look like the rest of the app in dark and light.
const SCENE_FOR: Record<EmptyIllustration, BuddySceneName> = {
  reports: "no-reports",
  team: "no-team",
  employees: "no-team",
  departments: "no-departments",
  invitations: "no-invitations",
  search: "no-results",
  submitted: "all-done",
};

function illustrationForTeamEmpty(
  message: string,
): EmptyIllustration | undefined {
  if (/submitted/i.test(message)) {
    return "submitted";
  }
  if (/no employees|no team|no one/i.test(message)) {
    return "team";
  }
  return undefined;
}

export function EmptyState({
  icon,
  illustration,
  art,
  title,
  description,
  action,
  size = "default",
  className,
}: {
  icon?: ReactNode;
  illustration?: EmptyIllustration;
  /** A specific buddy scene; overrides `illustration` (full-size layout only). */
  art?: BuddySceneName;
  title: string;
  description?: string;
  action?: ReactNode;
  /** `sm` is a compact layout for dialogs, popovers and in-card lists. */
  size?: "default" | "sm";
  className?: string;
}) {
  const compact = size === "sm";

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 py-6" : "gap-3 py-10",
        className,
      )}
    >
      {!compact && (art || illustration) ? (
        <BuddyScene
          name={art ?? SCENE_FOR[illustration as EmptyIllustration]}
          className="mb-1"
        />
      ) : icon ? (
        <div
          className={cn(
            "flex items-center justify-center rounded-full bg-muted text-muted-foreground",
            compact ? "size-9" : "size-12",
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{title}</p>
        {description && (
          <p className="max-w-[320px] text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export { illustrationForTeamEmpty };
export type { EmptyIllustration };
