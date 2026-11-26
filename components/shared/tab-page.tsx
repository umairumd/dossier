import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingNote, SkeletonLine } from "@/components/shared/skeletons";

/**
 * The body of one tab of a section (Reports, People, Organization). The
 * section's layout owns the title and the tab row, so they stay put while a
 * tab loads; the tab itself adds one intro row (a count or a sentence on
 * the left, its control on the right) and then its content.
 */
export function TabPage({
  description,
  action,
  phoneAction = true,
  children,
  className,
}: {
  description?: ReactNode;
  action?: ReactNode;
  /** false: the control is not shown on phones (a ListToolbar below carries it instead). */
  phoneAction?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {description || action ? <TabIntro description={description} action={action} phoneAction={phoneAction} /> : null}
      {children}
    </div>
  );
}

function TabIntro({ description, action, phoneAction }: { description?: ReactNode; action?: ReactNode; phoneAction: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-sm text-muted-foreground">
        {description}
      </div>
      {/* Same phone rule as PageHeader: the control takes its own row. */}
      {action ? (
        <div
          data-page-actions
          className={cn("shrink-0 max-sm:flex max-sm:w-full max-sm:items-center max-sm:gap-2", !phoneAction && "max-sm:hidden")}
        >
          {action}
        </div>
      ) : null}
    </div>
  );
}

/** The matching placeholder: every tab of a section loads with the same shape. */
export function TabPageSkeleton({
  label,
  description = true,
  action,
  actionClassName,
  children,
}: {
  label: string;
  /** false: no intro text; a string: shown as is (a sentence that never changes). */
  description?: boolean | string;
  action?: "button" | "nav";
  actionClassName?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5">
      <LoadingNote label={`Loading ${label}`} />
      {description || action ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {typeof description === "string" ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : description ? (
            <SkeletonLine className="w-48" />
          ) : (
            <span />
          )}
          {action ? (
            <Skeleton className={cn("h-9 rounded-lg", action === "button" ? "w-32" : "w-52", actionClassName)} />
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}
