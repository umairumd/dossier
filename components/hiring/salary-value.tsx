"use client";

import { HoverCard } from "radix-ui";
import { salaryDisplay } from "@/lib/hiring/format";
import { cn } from "@/lib/utils";

/**
 * A salary as Dossier read it, with the applicant's own words on hover:
 * "70k to 80k" shows as 70,000 – 80,000, and a written answer ("depends
 * on the work") shows in full on hover.
 */
export function SalaryValue({ min, max, raw, prefix = false, className }: { min: number | null; max: number | null; raw: string | null; prefix?: boolean; className?: string }) {
  const shown = salaryDisplay(min, max, raw);
  if (!shown) return <span className="text-muted-foreground/50">—</span>;
  const written = raw?.trim() ?? "";
  // Worth a hover when what's shown isn't exactly what they typed.
  const digits = (text: string) => text.replace(/[^\d]/g, "");
  const differs = !!written && (shown.plain || digits(written) !== digits(shown.text) || /[a-z]/i.test(written.replace(/pkr|rs\.?/gi, "")));
  const label = shown.plain ? shown.text : prefix && !/^[A-Z]{3} /.test(shown.text) ? `PKR ${shown.text}` : shown.text;

  const text = (
    <span
      className={cn(
        "truncate",
        shown.plain ? "text-[13px] text-muted-foreground italic" : "tabular-nums",
        // Their own words are a hover away; the underline only shows on hover, so the column stays calm.
        differs && "cursor-help decoration-muted-foreground/60 decoration-dotted underline-offset-4 hover:underline",
        className,
      )}
    >
      {label}
    </span>
  );
  if (!differs) return text;
  return (
    <HoverCard.Root openDelay={150} closeDelay={60}>
      <HoverCard.Trigger asChild>
        <span tabIndex={0} className="relative z-10 inline-flex max-w-full min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
          {text}
        </span>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content align="start" sideOffset={6} className="z-50 flex w-72 flex-col gap-2 rounded-xl border border-edge bg-popover p-3 text-popover-foreground shadow-lg">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">As they wrote it</span>
          <span className="text-sm break-words whitespace-pre-wrap">{written}</span>
          {!shown.plain && <span className="border-t border-line pt-2 text-xs text-muted-foreground">Read as {label} a month.</span>}
          {shown.plain && <span className="border-t border-line pt-2 text-xs text-muted-foreground">No amount could be read from this, so it isn&apos;t used for sorting.</span>}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}
