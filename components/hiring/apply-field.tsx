"use client";

import { useId } from "react";
import { Check, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Question } from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

// One question as applicants see it. Used by the form builder's preview, the
// form preview page and, later, the careers site, so all three look the same.

export type ApplyAnswer = string | string[];

const PLACEHOLDER: Partial<Record<Question["type"], string>> = {
  short_text: "Your answer",
  long_text: "Your answer",
  number: "0",
  link: "https://",
  email: "name@example.com",
  phone: "03XX XXXXXXX",
};

export function ApplyField({
  question,
  value,
  onChange,
  error,
  fileName,
}: {
  question: Question;
  value: ApplyAnswer | undefined;
  onChange: (value: ApplyAnswer) => void;
  error?: string;
  /** The chosen file's name, for file questions. */
  fileName?: string;
}) {
  const id = useId();
  if (question.type === "section") {
    return <h3 className="text-base font-semibold">{question.label}</h3>;
  }
  const text = typeof value === "string" ? value : "";
  const list = Array.isArray(value) ? value : [];

  return (
    <div className="flex flex-col gap-2" id={`q-${question.id}`}>
      <label htmlFor={id} className="text-sm font-medium leading-snug">
        {question.label}
        {question.required && <span className="text-danger"> *</span>}
      </label>
      {question.help && <p className="-mt-1 text-[13px] text-muted-foreground">{question.help}</p>}

      {question.type === "long_text" ? (
        <Textarea id={id} rows={4} value={text} placeholder={PLACEHOLDER.long_text} onChange={(event) => onChange(event.target.value)} aria-invalid={!!error} />
      ) : question.type === "single_choice" && (question.options?.length ?? 0) > 7 ? (
        // A long list reads better as a dropdown than as a wall of buttons.
        <Select value={text || undefined} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full" aria-invalid={!!error}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {(question.options ?? []).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
            ) : question.type === "single_choice" || question.type === "yes_no" ? (
        <div role="radiogroup" aria-labelledby={id} className={cn("flex gap-2", question.type === "yes_no" ? "flex-row" : "flex-col")}>
          {(question.type === "yes_no" ? ["Yes", "No"] : (question.options ?? [])).map((option) => (
            <Choice key={option} on={text === option} round label={option} onClick={() => onChange(option)} grow={question.type === "yes_no"} />
          ))}
        </div>
      ) : question.type === "multi_choice" ? (
        <div className="flex flex-col gap-2">
          {(question.options ?? []).map((option) => (
            <Choice
              key={option}
              on={list.includes(option)}
              label={option}
              onClick={() => onChange(list.includes(option) ? list.filter((item) => item !== option) : [...list, option])}
            />
          ))}
          <span className="text-xs text-muted-foreground">Choose all that apply.</span>
        </div>
      ) : question.type === "file" ? (
        <label
          htmlFor={id}
          className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed border-input px-4 py-6 text-center transition-colors hover:bg-fill-subtle"
        >
          <Upload className="size-5 text-muted-foreground" />
          <span className="text-sm font-medium">{fileName ?? "Choose a file"}</span>
          <span className="text-xs text-muted-foreground">PDF, Word, JPG or PNG, up to 10 MB</span>
          <input id={id} type="file" className="sr-only" accept=".pdf,.docx,.jpg,.jpeg,.png" onChange={(event) => onChange(event.target.files?.[0]?.name ?? "")} />
        </label>
      ) : (
        <Input
          id={id}
          type={question.type === "number" ? "number" : question.type === "date" ? "date" : question.type === "email" ? "email" : question.type === "link" ? "url" : question.type === "phone" ? "tel" : "text"}
          inputMode={question.type === "number" ? "numeric" : undefined}
          value={text}
          placeholder={PLACEHOLDER[question.type]}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={!!error}
        />
      )}
      {error && <p className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}

function Choice({ on, label, onClick, round, grow }: { on: boolean; label: string; onClick: () => void; round?: boolean; grow?: boolean }) {
  return (
    <button
      type="button"
      role={round ? "radio" : "checkbox"}
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        on ? "border-foreground bg-fill-subtle" : "border-input hover:bg-fill-subtle",
        grow && "flex-1 justify-center",
      )}
    >
      {!grow && (
        <span
          className={cn(
            "flex size-4 shrink-0 items-center justify-center border",
            round ? "rounded-full" : "rounded-[4px]",
            on ? "border-foreground bg-foreground text-background" : "border-input",
          )}
        >
          {on && (round ? <span className="size-1.5 rounded-full bg-background" /> : <Check className="size-3" />)}
        </span>
      )}
      <span className="min-w-0">{label}</span>
    </button>
  );
}
