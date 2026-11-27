"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { readReportReactions, toggleCommentReaction, toggleReportReaction, type CommentReactions } from "@/lib/actions/report-reactions";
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
const SIZES = { sm: "h-5", md: "h-7 px-2.5 text-[13px]", lg: "h-12 min-w-12 justify-center gap-1.5 rounded-xl px-3 text-sm sm:h-11 sm:min-w-11" } as const;
const ICONS = { sm: "size-3", md: "size-3.5", lg: "size-4" } as const;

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
  /** lg sits beside the comment box in the report reader, at its height (48px on phones, 44px from sm up). */
  size?: "sm" | "md" | "lg";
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
        className={cn("inline-flex items-center gap-1 rounded-full bg-fill-active px-2 text-xs tabular-nums text-muted-foreground ring-1 ring-inset ring-line-strong", SIZES[size], className)}
      >
        <ThumbsUp className={ICONS[size]} />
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
        SIZES[size],
        mine ? "bg-ok/12 text-ok ring-ok/30 hover:bg-ok/20" : "bg-fill-active text-muted-foreground ring-line-strong hover:bg-fill-hover hover:text-foreground",
        className,
      )}
    >
      <ThumbsUp className={cn(ICONS[size], mine && "fill-current")} />
      {count > 0 ? count : null}
    </button>
  );
}

/**
 * The small thumbs up on a comment, beside its delete button. With none yet it
 * shows on hover only (like delete); once given, the count stays. Your own
 * comment shows the count, nothing to press. The parent owns the state so the
 * list loads all of a report's counts in one request.
 */
export function CommentThumbsUp({
  commentId,
  value,
  canReact,
  onChange,
}: {
  commentId: string;
  value: CommentReactions | undefined;
  canReact: boolean;
  onChange: (next: CommentReactions) => void;
}) {
  const [pending, startTransition] = useTransition();
  const count = value?.count ?? 0;
  const mine = value?.mine ?? false;
  const title = value ? who(value.names, mine) : "";

  if (!canReact) {
    if (count === 0) return null;
    return (
      <span title={title} className="inline-flex h-7 items-center gap-1 px-1.5 text-xs tabular-nums text-muted-foreground">
        <ThumbsUp className="size-3.5" />
        {count}
      </span>
    );
  }

  const toggle = () => {
    if (!value) return;
    const before = value;
    onChange(mine ? { count: Math.max(0, count - 1), names: value.names, mine: false } : { count: count + 1, names: value.names, mine: true });
    startTransition(async () => {
      const result = await toggleCommentReaction(commentId);
      if (!result.ok) {
        onChange(before);
        toast.error(result.error);
        return;
      }
      onChange({ count: result.count, names: before.names, mine: result.on });
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending || !value}
      aria-pressed={mine}
      aria-label={mine ? `Take back your thumbs up (${count})` : `Thumbs up this comment (${count})`}
      title={title}
      className={cn(
        "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs tabular-nums transition-[color,opacity] outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50",
        mine ? "text-ok hover:bg-ok/10" : "text-muted-foreground hover:bg-fill-hover hover:text-foreground",
        count === 0 && "opacity-0 group-hover/comment:opacity-100",
      )}
    >
      <ThumbsUp className={cn("size-3.5", mine && "fill-current")} />
      {count > 0 ? count : null}
    </button>
  );
}
