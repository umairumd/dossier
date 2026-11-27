"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createOrganization } from "@/lib/actions/organizations";

export function NewOrganizationForm() {
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await createOrganization({ name });
          if (result && !result.ok) toast.error(result.error);
        });
      }}
    >
      <Field label="Organization name" htmlFor="org-name">
        <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoFocus disabled={pending} />
      </Field>
      <Button type="submit" className="w-full" disabled={pending || name.trim().length < 2}>
        {pending ? (<><Loader2 className="size-4 animate-spin" />Creating…</>) : "Create organization"}
      </Button>
    </form>
  );
}
