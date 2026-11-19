"use client";

import { AlertCircle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// Markers beside a person's name live in components/shared/person-tags.tsx.

export function NoMembersIndicator() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex shrink-0 cursor-help"
          aria-label="No members assigned to this department"
        >
          <AlertCircle className="size-3.5 text-warn" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <p>No members assigned to this department</p>
      </TooltipContent>
    </Tooltip>
  );
}
