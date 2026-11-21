"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyImportedQuestions } from "@/lib/actions/admin/hiring";

// Shown when a role has none of its own questions but an imported sheet
// does: one click makes them the role's form (it still needs publishing).
export function UseImportedBanner({ openingId, versionId, count, goToForm = true }: { openingId: string; versionId: string; count: number; goToForm?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warn/10 px-4 py-3 text-sm ring-1 ring-inset ring-warn/30">
      <span className="min-w-0 flex-1">
        This role has no questions of its own yet. Use the {count} questions from your imported sheet?
      </span>
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await copyImportedQuestions(openingId, versionId);
            if (!result.ok) return void toast.error(result.error);
            toast.success("Questions added. Check them, then publish.");
            if (goToForm) router.push(`/hiring/${openingId}/form`);
            else router.refresh();
          })
        }
      >
        Use them
      </Button>
    </div>
  );
}
