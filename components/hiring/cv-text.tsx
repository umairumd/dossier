"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { FileSearch, Loader2, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { readApplicantCv } from "@/lib/actions/admin/hiring-ai";
import { CV_STATUS_LABEL } from "@/lib/hiring/cv-text";
import type { ApplicationDetail } from "@/lib/hiring/types";

/**
 * "Parsed CV", beside the CV link: the text our CV parser got from it,
 * which is what the AI review sees, in a popover. Before it's read (older
 * and imported applicants), the same spot parses it. Our own CV parser, not
 * the AI allowance.
 */
export function CvTextButton({ applicationId, cv, readerReady, className }: { applicationId: string; cv: ApplicationDetail["cv"]; readerReady: boolean; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (!cv.found) return null;

  function read() {
    startTransition(async () => {
      const result = await readApplicantCv(applicationId);
      if (!result.ok) return void toast.error(result.error);
      if (result.status === "ok") toast.success("CV parsed. Open “Parsed CV” to see it.");
      else toast.error(result.error ?? "The CV couldn't be parsed.");
      router.refresh();
    });
  }

  // Styled by the page (a segment of the applicant's action bar); a plain link otherwise.
  const link = className ?? "flex items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline disabled:opacity-60 data-[state=open]:underline [&>svg]:shrink-0";

  if (cv.status !== "ok") {
    if (!readerReady) return null;
    const failed = cv.status !== null;
    return (
      <button type="button" onClick={read} disabled={pending} className={link} title={failed ? (cv.error ?? undefined) : "Turn the CV into text for the AI review"}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileSearch className="size-4" aria-hidden />}
        {pending ? "Parsing CV…" : failed ? `${CV_STATUS_LABEL[cv.status!]} · try again` : "Parse CV"}
      </button>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={link}>
          <FileSearch className="size-4" aria-hidden />
          Parsed CV
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-[min(36rem,calc(100vw-2rem))] flex-col gap-0 p-0">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <span className="flex min-w-0 flex-col">
            <span className="text-[13px] font-medium">Parsed CV</span>
            <span className="text-[11.5px] leading-snug text-muted-foreground">
              What the AI review sees{cv.readAt ? ` · parsed ${formatDistanceToNow(new Date(cv.readAt), { addSuffix: true })}` : ""}. Name, email, phone and links are hidden from the AI.
            </span>
          </span>
          {readerReady && (
            <Button variant="ghost" size="icon" className="ml-auto size-7 shrink-0 text-muted-foreground" onClick={read} disabled={pending} aria-label="Parse the CV again" title="Parse again">
              {pending ? <Loader2 className="animate-spin" /> : <RotateCw />}
            </Button>
          )}
        </div>
        <div className="max-h-[min(32rem,60svh)] overflow-y-auto px-4 py-3 [scrollbar-width:thin]">
          <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground/90">{cv.text}</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
