"use client";

import { useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A text box that turns each entry into a tag: Enter or a comma adds what was
 * typed, Backspace on an empty box removes the last tag, and pasting "a, b, c"
 * adds three. Duplicates (ignoring case) are skipped. What is still typed when
 * the box loses focus is added too, so nothing is lost on Save.
 */
export function TagInput({
  id,
  value,
  onChange,
  placeholder,
  max = 30,
  className,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  max?: number;
  className?: string;
}) {
  const [draft, setDraft] = useState("");

  const add = (raw: string[], rest = "") => {
    const next = [...value];
    for (const item of raw) {
      const tag = item.trim().slice(0, 60);
      if (!tag || next.length >= max) continue;
      if (next.some((t) => t.toLowerCase() === tag.toLowerCase())) continue;
      next.push(tag);
    }
    if (next.length !== value.length) onChange(next);
    setDraft(rest);
  };

  // Commas are handled here as well as on keydown: phone keyboards (and
  // pasted or autofilled text) often change the box without a "," key event.
  const onType = (text: string) => {
    if (!text.includes(",")) {
      setDraft(text);
      return;
    }
    const parts = text.split(",");
    const rest = parts.pop() ?? "";
    add(parts, rest.trimStart());
  };

  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Read the box itself: fast typing can run ahead of the draft state.
    const typed = event.currentTarget.value;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      if (typed.trim()) add([typed]);
    } else if (event.key === "Backspace" && typed === "" && value.length > 0) {
      event.preventDefault();
      remove(value.length - 1);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!text.includes(",") && !text.includes("\n")) return;
    event.preventDefault();
    add(text.split(/[,\n]/));
  };

  return (
    <div
      className={cn(
        "flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        className,
      )}
      onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement | null)?.focus()}
    >
      {value.map((tag, index) => (
        <span key={tag} className="inline-flex h-6 items-center gap-1 rounded-md bg-fill-active pl-2 pr-1 text-[13px] ring-1 ring-inset ring-line-strong">
          {tag}
          <button
            type="button"
            className="grid size-4 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={`Remove ${tag}`}
            onClick={(e) => {
              e.stopPropagation();
              remove(index);
            }}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => onType(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onBlur={(e) => e.currentTarget.value.trim() && add([e.currentTarget.value])}
        placeholder={value.length === 0 ? placeholder : undefined}
        className="h-6 min-w-24 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
      />
    </div>
  );
}
