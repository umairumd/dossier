"use client";

import { useState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/actions/auth";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Field } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [isPending, setIsPending] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!String(form.get("email") ?? "").trim()) return;

    setIsPending(true);
    try {
      await requestPasswordReset(form);
    } catch {
      // The message below is the same whatever happened.
    }
    setIsPending(false);
    setSent(true);
  };

  return (
    <AuthCard
      title="Reset password"
      description="Enter your email and we'll send you a reset link."
      footer={<Link href="/login">Back to sign in</Link>}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {sent && (
          <AuthNotice>
            If an account exists for that email, a reset link is on its way.
            It works for an hour. It can take a few minutes to arrive; check spam if you don&apos;t see it.
          </AuthNotice>
        )}

        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
          />
        </Field>

        <Button type="submit" className="mt-1 w-full" disabled={isPending}>
          {isPending ? "Sending…" : sent ? "Send again" : "Send reset link"}
        </Button>
      </form>
    </AuthCard>
  );
}
