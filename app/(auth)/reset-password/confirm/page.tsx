import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { confirmPasswordReset } from "@/lib/actions/auth";
import { RESET_LINK_MINUTES } from "@/lib/resets/state";
import { isResetCode, lookupPasswordReset } from "@/lib/resets/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

// Where a password reset link lands. Opening this page uses nothing up, and
// neither does pressing Continue: a reset link stays good for
// RESET_LINK_MINUTES, until a new password has been saved. Mail apps,
// WhatsApp and security scanners can open the link, and even press the
// button, without spoiling it for the person it was sent to. Same idea as
// /accept-invite.

export const metadata: Metadata = {
  title: "Reset your password",
  robots: { index: false, follow: false },
  // Keeps the code out of the Referer header.
  referrer: "no-referrer",
};

const TOKEN = /^[A-Za-z0-9_-]{16,200}$/;
const NEW_LINK = <Link href="/forgot-password">Request a new link</Link>;
const BACK = <Link href="/login">Back to sign in</Link>;

function Problem({ title, description }: { title: string; description: string }) {
  return (
    <AuthCard title={title} description={description} footer={BACK}>
      <Button asChild className="w-full">
        <Link href="/forgot-password">Request a new link</Link>
      </Button>
    </AuthCard>
  );
}

export default async function ConfirmResetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = raw && TOKEN.test(raw) ? raw : null;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;

  if (!token) {
    return (
      <Problem
        title="This reset link is incomplete"
        description="Part of the link is missing. Open it again from your email, or request a new one."
      />
    );
  }

  let notice: string | null = null;
  // Links from before resets had their own codes are Supabase tokens: one use only.
  let note = "For your security, this link can be used once.";

  if (isResetCode(token)) {
    const reset = await lookupPasswordReset(createAdminClient(), token);

    if (!reset) {
      return (
        <Problem
          title="We couldn't verify this link"
          description="It may be incomplete or mistyped. Open it again from your email, or request a new one."
        />
      );
    }
    if (reset.state === "used") {
      return (
        <AuthCard
          title="Your password has been changed"
          description="This link has already been used. Sign in with your new password."
          footer={NEW_LINK}
        >
          <Button asChild className="w-full">
            <Link href="/login">Sign in</Link>
          </Button>
        </AuthCard>
      );
    }
    if (reset.state === "expired") {
      return (
        <Problem
          title="This reset link has expired"
          description={`For your security, reset links are valid for ${RESET_LINK_MINUTES} minutes. Request a new one to continue.`}
        />
      );
    }
    if (reset.state === "closed") {
      return (
        <AuthCard
          title="This account is inactive"
          description="Contact your organization's administrator to restore access."
          footer={BACK}
        />
      );
    }

    note = `For your security, this link expires ${RESET_LINK_MINUTES} minutes after it was requested.`;
    if (error === "busy") notice = "Too many attempts. Please wait a few minutes and try again.";
    else if (error === "failed") notice = "We couldn't start your session. Please try again.";
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Continue to choose a new password for your Dossier account."
      footer={BACK}
    >
      <form action={confirmPasswordReset} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {notice ? <AuthNotice tone="danger">{notice}</AuthNotice> : null}
        <Button type="submit" className="w-full">
          Continue
        </Button>
        <p className="text-center text-xs text-muted-foreground">{note}</p>
      </form>
    </AuthCard>
  );
}
