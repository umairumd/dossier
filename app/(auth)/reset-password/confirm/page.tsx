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
const NEW_LINK = <Link href="/forgot-password">Send a new reset link</Link>;

function Problem({ title, description }: { title: string; description: string }) {
  return <AuthCard title={title} description={description} footer={NEW_LINK} />;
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
        description="Part of the link is missing. Open it again from the email, or ask for a new one."
      />
    );
  }

  let notice: string | null = null;
  // Links from before resets had their own codes are Supabase tokens: one use only.
  let note = "This link works once. Continue on the device you want to use.";

  if (isResetCode(token)) {
    const reset = await lookupPasswordReset(createAdminClient(), token);

    if (!reset) {
      return (
        <Problem
          title="This reset link isn't recognised"
          description="Open it again from the email, or ask for a new one."
        />
      );
    }
    if (reset.state === "used") {
      return (
        <AuthCard
          title="Your password was already changed"
          description="This link has done its job. Sign in with your new password, or ask for another link if you need to change it again."
          footer={NEW_LINK}
        >
          <Button asChild className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </AuthCard>
      );
    }
    if (reset.state === "expired") {
      return (
        <Problem
          title="This reset link has expired"
          description={`Reset links last ${RESET_LINK_MINUTES} minutes. Ask for a new one and use the latest email.`}
        />
      );
    }
    if (reset.state === "closed") {
      return (
        <AuthCard
          title="This account isn't active"
          description="Ask an owner or admin at your organization to reactivate it."
          footer={<Link href="/login">Back to sign in</Link>}
        />
      );
    }

    note = "Continue on the device you want to use. You can come back to this link until you've chosen a new password.";
    if (error === "busy") notice = "Too many attempts. Wait a few minutes and press Continue again.";
    else if (error === "failed") notice = "Something went wrong signing you in. Press Continue to try again.";
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Continue to choose a new password for your Dossier account."
      footer={<Link href="/login">Back to sign in</Link>}
    >
      <form action={confirmPasswordReset} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {notice ? <AuthNotice tone="danger">{notice}</AuthNotice> : null}
        <AuthNotice>{note}</AuthNotice>
        <Button type="submit" className="w-full">
          Continue
        </Button>
      </form>
    </AuthCard>
  );
}
