"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Coins, FileUp, ListChecks, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { rereadSalaries } from "@/lib/actions/admin/hiring";

/** Setup actions used now and then, kept out of the way of the main button. */
export function HiringMenu() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function reread() {
    startTransition(async () => {
      const result = await rereadSalaries();
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.changed ? `Updated ${result.changed} salaries.` : "Every salary is already read correctly.");
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="More" disabled={pending}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem asChild>
          <Link href="/hiring/import">
            <FileUp />
            Import a sheet
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/hiring/shared">
            <ListChecks />
            Shared questions
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={reread}>
          <Coins />
          Re-read salary answers
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
