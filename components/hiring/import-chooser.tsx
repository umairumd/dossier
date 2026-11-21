"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Mode = "one" | "several";

/** First question on the import page: is this sheet for one role or a combined form? */
export function ImportChooser({ roles, children }: { roles: { id: string; title: string }[]; children: React.ReactNode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(null);
  const [roleId, setRoleId] = useState("");

  const choices: { value: Mode; title: string; hint: string }[] = [
    { value: "one", title: "One role", hint: "The sheet came from a single role's form." },
    { value: "several", title: "Several roles", hint: "One form for many roles, with a column for the role." },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        {choices.map((choice) => (
          <button
            key={choice.value}
            type="button"
            onClick={() => setMode(choice.value)}
            className={cn(
              "surface-card flex flex-col gap-1 rounded-xl bg-card p-4 text-left ring-1 ring-inset transition-colors",
              mode === choice.value ? "ring-primary" : "ring-transparent hover:ring-border",
            )}
          >
            <span className="text-sm font-medium">{choice.title}</span>
            <span className="text-[13px] text-muted-foreground">{choice.hint}</span>
          </button>
        ))}
      </div>

      {mode === "one" &&
        (roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Create the role first, then import its sheet.</p>
        ) : (
          <div className="flex max-w-2xl flex-wrap items-center gap-3">
            <Select value={roleId} onValueChange={setRoleId}>
              <SelectTrigger className="w-72">
                <SelectValue placeholder="Choose the role" />
              </SelectTrigger>
              <SelectContent>
                {roles.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button disabled={!roleId} onClick={() => router.push(`/hiring/${roleId}/import`)}>
              Continue
            </Button>
          </div>
        ))}

      {mode === "several" && children}
    </div>
  );
}
