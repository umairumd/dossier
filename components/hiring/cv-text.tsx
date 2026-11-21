"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ChevronDown, FileText, Loader2, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readApplicantCv } from "@/lib/actions/admin/hiring-ai";
import { CV_STATUS_LABEL } from "@/lib/hiring/cv-text";
import type { ApplicationDetail } from "@/lib/hiring/types";
import { cn } from "@/lib/utils";

/**
 * The applicant's CV as our CV reader read it: what the AI review sees.
 * Folded by default; Read CV for applicants whose CV hasn't been read yet.
 * Reading uses our own CV reader, not the AI allowance.
 */
export function CvTextPanel({ applicationId, cv, readerReady }: { applicationId: string; cv: ApplicationDetail["cv"]; readerReady: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!cv.found) return null;

  function read() {
    startTransition(async () => {
      const result = await readApplicantCv(applicationId);
      if (!result.ok) return void toast.error(result.error);
      if (result.status === "ok") {
        toast.success("CV read.");
        setOpen(true);
      } else toast.error(result.error ?? "The CV couldn't be read.");
      router.refresh();
    });
  }

  const readButton = (label: string) =>
    readerReady && (
      <Button variant="outline" size="sm" onClick={read} disabled={pending}>
        {pending ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <FileText data-icon="inline-start" />}
        {pending ? "Reading…" : label}
      </Button>
    );

  if (cv.status !== "ok") {
    const failed = cv.status !== null;
    return (
      <section aria-label="CV text" className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-[13px] font-medium">
            <FileText className="size-4 text-muted-foreground" aria-hidden />
            {failed ? `CV: ${CV_STATUS_LABEL[cv.status!].toLowerCase()}` : "CV not read yet"}
          </span>
          <span className="text-xs text-muted-foreground">
            {failed ? cv.error : readerReady ? "Read it into text for the AI review and for skimming here. It's read once and kept." : "The CV reader isn't set up yet."}
          </span>
        </span>
        {readButton(failed ? "Try again" : "Read CV")}
      </section>
    );
  }

  return (
    <section aria-label="CV text" className="surface-card flex flex-col rounded-xl bg-card">
      <div className="flex items-center gap-2 px-4 py-3">
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] font-medium">
          <FileText className="size-4 text-muted-foreground" aria-hidden />
          CV as read
          <span className="truncate text-xs font-normal text-muted-foreground">
            · what the AI review sees{cv.readAt ? ` · read ${formatDistanceToNow(new Date(cv.readAt), { addSuffix: true })}` : ""}
          </span>
          <ChevronDown className={cn("ml-auto size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {readerReady && (
          <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" onClick={read} disabled={pending} aria-label="Read the CV again" title="Read again">
            {pending ? <Loader2 className="animate-spin" /> : <RotateCw />}
          </Button>
        )}
      </div>
      {open && (
        <div className="max-h-[28rem] overflow-y-auto border-t border-line px-4 py-3 [scrollbar-width:thin]">
          <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground/90">{cv.text}</p>
        </div>
      )}
    </section>
  );
}
