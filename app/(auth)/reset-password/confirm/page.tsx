import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { confirmPasswordReset } from "@/lib/actions/auth";

// Where a password reset link lands. Opening this page does nothing to the
// link: the one-time token is only used when the person presses Continue
// (a form post). Mail apps, WhatsApp and security scanners fetch links to
// build previews; if the token were spent on that first fetch, the link
// would be dead before the person ever clicked it. Same idea as
// /accept-invite.

export const metadata: Metadata = {
  title: "Reset your password",
  robots: { index: false, follow: false },
  // Keeps the token out of the Referer header.
  referrer: "no-referrer",
};

const TOKEN = /^[A-Za-z0-9_-]{16,200}$/;

export default async function ConfirmResetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = raw && TOKEN.test(raw) ? raw : null;

  if (!token) {
    return (
      <AuthCard
        title="This reset link can't be used"
        description="It may have expired or already been used. Ask for a new one and use the latest email."
        footer={<Link href="/forgot-password">Send a new reset link</Link>}
      />
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Continue to choose a new password for your Dossier account."
      footer={<Link href="/login">Back to sign in</Link>}
    >
      <form action={confirmPasswordReset} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        <AuthNotice>This link works once. Continue on the device you want to use.</AuthNotice>
        <Button type="submit" className="w-full">
          Continue
        </Button>
      </form>
    </AuthCard>
  );
}
