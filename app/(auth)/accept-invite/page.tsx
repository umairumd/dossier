import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { acceptInvite } from "@/lib/actions/auth";

// Where an invitation link lands. Opening this page does nothing to the
// link: the one-time token is only used when the person presses Continue
// (a form post). WhatsApp, mail apps and security scanners fetch links to
// build previews; if the token were spent on that first fetch, the link
// would be dead before the person ever clicked it.

export const metadata: Metadata = {
  title: "Accept your invitation",
  robots: { index: false, follow: false },
  // Keeps the token out of the Referer header.
  referrer: "no-referrer",
};

const TOKEN = /^[A-Za-z0-9_-]{16,200}$/;

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = raw && TOKEN.test(raw) ? raw : null;
  const failed = params.error !== undefined;

  if (!token || failed) {
    return (
      <AuthCard
        title="This invitation link can't be used"
        description="It may have expired or already been used. Ask the person who invited you to send a new one."
        footer={<Link href="/login">Already set a password? Sign in</Link>}
      />
    );
  }

  return (
    <AuthCard
      title="Welcome to Dossier"
      description="You've been invited to join your team. Continue to choose a password and finish setting up your account."
      footer={<Link href="/login">Already set a password? Sign in</Link>}
    >
      <form action={acceptInvite} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        <AuthNotice>This link works once. Continue on the device you want to use.</AuthNotice>
        <Button type="submit" className="w-full">
          Continue
        </Button>
      </form>
    </AuthCard>
  );
}
