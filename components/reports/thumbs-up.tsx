"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { readReportReactions, toggleReportReaction } from "@/lib/actions/report-reactions";
import type { ReportReactions } from "@/lib/supabase/queries/report-reactions";
import { cn } from "@/lib/utils";

function who(names: string[], mine: boolean): string {
  const list = mine ? ["You", ...names.filter((n) => n !== "You")] : names;
  if (list.length === 0) return "No thumbs up yet";
  if (list.length <= 3) return list.join(", ");
  return `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`;
}

/**
 * A thumbs up with its count. `canReact` false (your own report) shows the
 * count only. Given `initial`, it renders at once; without it, it loads the
 * count when it mounts (readers opened from Home or Attendance).
 */
export function ThumbsUpButton({
  reportId,
  initial,
  canReact,
  size = "sm",
  className,
}: {
  reportId: string;
  initial?: ReportReactions;
  canReact: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const router = useRouter();
  // Local copy for the optimistic flip; a new `initial` (after refresh) wins.
  const [local, setLocal] = useState<{ from: ReportReactions | undefined; value: ReportReactions | null }>({ from: initial, value: initial ?? null });
  const state = local.from === initial ? local.value : (initial ?? null);
  const setState = (value: ReportReactions | null) => setLocal({ from: initial, value });
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (initial) return;
    let live = true;
    readReportReactions(reportId).then((r) => {
      if (live) setLocal({ from: undefined, value: r });
    });
    return () => {
      live = false;
    };
  }, [reportId, initial]);

  const count = state?.count ?? 0;
  const mine = state?.mine ?? false;
  const title = state ? who(state.names, mine) : "";

  const toggle = () => {
    if (!state) return;
    const next: ReportReactions = mine
      ? { count: Math.max(0, state.count - 1), names: state.names.filter((n) => n !== "You"), mine: false }
      : { count: state.count + 1, names: ["You", ...state.names], mine: true };
    setState(next);
    startTransition(async () => {
      const result = await toggleReportReaction(reportId);
      if (!result.ok) {
        setState(state);
        toast.error(result.error);
        return;
      }
      setState({ ...next, count: result.count, mine: result.on });
      router.refresh();
    });
  };

  if (!canReact) {
    if (count === 0) return null;
    return (
      <span
        title={title}
        className={cn("inline-flex items-center gap-1 rounded-full bg-fill-active px-2 text-xs tabular-nums text-muted-foreground ring-1 ring-inset ring-line-strong", size === "sm" ? "h-5" : "h-7 px-2.5 text-[13px]", className)}
      >
        <ThumbsUp className={size === "sm" ? "size-3" : "size-3.5"} />
        {count}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending || !state}
      aria-pressed={mine}
      aria-label={mine ? `Take back your thumbs up (${count})` : `Thumbs up (${count})`}
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 text-xs tabular-nums ring-1 ring-inset transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        size === "sm" ? "h-5" : "h-7 px-2.5 text-[13px]",
        mine ? "bg-ok/12 text-ok ring-ok/30 hover:bg-ok/20" : "bg-fill-active text-muted-foreground ring-line-strong hover:bg-fill-hover hover:text-foreground",
        className,
      )}
    >
      <ThumbsUp className={cn(size === "sm" ? "size-3" : "size-3.5", mine && "fill-current")} />
      {count > 0 ? count : null}
    </button>
  );
}
