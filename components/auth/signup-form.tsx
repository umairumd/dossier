"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { signUp } from "@/lib/actions/signup";
import { AuthNotice } from "@/components/auth/auth-card";
import { Field } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SignupForm() {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (formData: FormData) => {
    setError(null);
    startTransition(async () => {
      const result = await signUp(formData);
      if (result?.error) setError(result.error);
    });
  };

  return (
    <form action={handleSubmit} className="flex flex-col gap-4">
      {error ? <AuthNotice tone="danger">{error}</AuthNotice> : null}
      <Field label="Organization" htmlFor="organization" hint="Your company or team. You can rename it later.">
        <Input id="organization" name="organization" required maxLength={80} autoComplete="organization" disabled={isPending} autoFocus />
      </Field>
      <Field label="Your name" htmlFor="name">
        <Input id="name" name="name" required maxLength={120} autoComplete="name" disabled={isPending} />
      </Field>
      <Field label="Work email" htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" disabled={isPending} />
      </Field>
      <Field label="Password" htmlFor="password" hint="At least 8 characters.">
        <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" disabled={isPending} />
      </Field>
      <div className="hidden" aria-hidden>
        <label htmlFor="website">Website</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <Button type="submit" className="mt-1 w-full" disabled={isPending}>
        {isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Creating your organization…
          </>
        ) : (
          "Create organization"
        )}
      </Button>
    </form>
  );
}
