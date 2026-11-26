"use client";

import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * The controls above a list (search, status, sort…).
 *
 * Desktop: the children as they are. Phone: one compact row that sticks
 * under the top bar while the list scrolls — the `lead` control (a date or
 * month stepper, say) and a "Filters" button that opens the children in a
 * sheet. `active` is how many filters are set away from their default; it
 * shows on the button so a narrowed list is never a mystery.
 */
export function ListToolbar({
  lead,
  trailing,
  active = 0,
  title = "Filters",
  description = "Narrow the list.",
  children,
  className,
  inline = false,
}: {
  lead?: ReactNode;
  /** Phone only: the page's primary action (New…, Invite…), kept in the sticky row instead of its own bar. */
  trailing?: ReactNode;
  active?: number;
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  /** true when it sits inside a flex row with other controls: on desktop the children join that row, on phones the sticky row takes the row's full width. */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={cn("max-sm:hidden", inline && "contents", className)}>{children}</div>

      <div
        className={cn(
          // Above the list's own positioned bits (row menus, checkboxes) and
          // below the top bar (z-20) and any open sheet.
          "sticky top-14 z-[15] flex items-center gap-2 bg-background/95 py-2 backdrop-blur sm:hidden",
          inline ? "w-full" : "-mx-4 px-4",
        )}
      >
        {lead ? <div className="min-w-0 flex-1">{lead}</div> : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => setOpen(true)}
          className={cn("h-10 shrink-0", !lead && !trailing && "flex-1")}
          aria-label={active > 0 ? `Filters, ${active} applied` : "Filters"}
        >
          <SlidersHorizontal data-icon="inline-start" />
          Filters
          {active > 0 ? <span className="text-muted-foreground tabular-nums">· {active}</span> : null}
        </Button>
        {trailing ? <div className="flex min-w-0 flex-1 items-center [&>*]:h-10 [&>*]:w-full">{trailing}</div> : null}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto rounded-t-2xl p-4 sm:hidden">
          <SheetHeader className="p-0 pb-3 text-left">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {/* Every control takes the full width here, whatever it does on desktop. */}
          <div className="flex flex-col gap-3 [&_[data-slot=select-trigger]]:w-full [&>*]:w-full">{children}</div>
          <SheetFooter className="p-0 pt-4">
            <Button type="button" onClick={() => setOpen(false)} className="w-full">
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
