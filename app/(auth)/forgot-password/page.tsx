"use client";

import { useState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { requestPasswordReset } from "@/lib/actions/auth";
import { AuthCard } from "@/components/auth/auth-card";
import { Field } from "@/components/shared/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const BACK = <Link href="/login">Back to sign in</Link>;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [isPending, setIsPending] = useState(false);

  const send = async (address: string) => {
    const form = new FormData();
    form.set("email", address);
    setIsPending(true);
    try {
      await requestPasswordReset(form);
    } catch {
      // The screen says the same thing whatever happened.
    }
    setIsPending(false);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    await send(address);
    setSentTo(address);
  };

  if (sentTo) {
    return (
      <AuthCard
        title="Check your email"
        description={
          <>
            If an account exists for <span className="font-medium text-foreground">{sentTo}</span>, we&apos;ve
            sent a link to reset your password.
          </>
        }
        footer={BACK}
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg bg-fill-hover p-3 text-[13px] leading-relaxed text-muted-foreground">
            <MailCheck className="mt-0.5 size-4 shrink-0 text-foreground/70" aria-hidden />
            <span>The link expires in 60 minutes. If it doesn&apos;t arrive within a few minutes, check your spam folder.</span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:flex-1"
              disabled={isPending || resent}
              onClick={async () => {
                await send(sentTo);
                setResent(true);
              }}
            >
              {isPending ? "Sending…" : resent ? "Email sent again" : "Resend email"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full sm:flex-1"
              onClick={() => {
                setSentTo(null);
                setResent(false);
              }}
            >
              Use a different email
            </Button>
          </div>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter the email address you use for Dossier and we'll send you a link to reset it."
      footer={BACK}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label="Email address" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoFocus
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Button type="submit" className="mt-1 w-full" disabled={isPending}>
          {isPending ? "Sending…" : "Send reset link"}
        </Button>
      </form>
    </AuthCard>
  );
}
