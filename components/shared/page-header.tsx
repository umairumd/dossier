import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Vertical spacing below the header is owned by the parent page container
// (`flex flex-col gap-6`), so the header itself carries no outer margin.
export function PageHeader({
  title,
  count,
  countLabel,
  description,
  action,
  phoneAction = true,
  children,
  className,
}: {
  title: ReactNode;
  count?: number;
  countLabel?: string;
  description?: ReactNode;
  action?: ReactNode;
  /** false: the control is not shown on phones (a ListToolbar below carries it instead). */
  phoneAction?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const hasSubtitle = count !== undefined || description;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xl font-semibold tracking-tight">{title}</h1>
          {hasSubtitle && (
            <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-sm text-muted-foreground">
              {count !== undefined && (
                <span>
                  {count} {countLabel ?? "items"}
                </span>
              )}
              {description}
            </div>
          )}
        </div>
        {/* On a phone the controls take their own full-width row, the same
            way on every page: a lone button fills it, a date or month
            stepper stretches to fill what the icon buttons beside it leave
            (see [data-page-actions] in globals.css). */}
        {action && (
          <div
            data-page-actions
            className={cn("shrink-0 max-sm:flex max-sm:w-full max-sm:items-center max-sm:gap-2", !phoneAction && "max-sm:hidden")}
          >
            {action}
          </div>
        )}
      </div>
      {children && (
        <div className="mt-1 animate-in fade-in-0 duration-300 slide-in-from-bottom-2">
          {children}
        </div>
      )}
    </div>
  );
}
