import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { acceptInvite } from "@/lib/actions/auth";
import { INVITE_LINK_DAYS } from "@/lib/invites/state";
import { isInviteCode, lookupInvitation, noteInvitationOpened } from "@/lib/invites/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

// Where an invitation link lands. Opening this page uses nothing up, and
// neither does pressing Continue: an invitation stays good for
// INVITE_LINK_DAYS, until the person has finished setting up their account.
// WhatsApp, mail apps and security scanners can open the link, and even
// press the button, without spoiling it for the person it was sent to.

export const metadata: Metadata = {
  title: "Accept your invitation",
  robots: { index: false, follow: false },
  // Keeps the code out of the Referer header.
  referrer: "no-referrer",
};

const TOKEN = /^[A-Za-z0-9_-]{16,200}$/;
const SIGN_IN = <Link href="/login">Already set a password? Sign in</Link>;

function Problem({ title, description }: { title: string; description: string }) {
  return <AuthCard title={title} description={description} footer={SIGN_IN} />;
}

export default async function AcceptInvitePage({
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
        title="This invitation link is incomplete"
        description="Part of the link is missing. Open it again from the email, or ask the person who invited you to send a new one."
      />
    );
  }

  let notice: string | null = null;

  if (isInviteCode(token)) {
    const admin = createAdminClient();
    const invitation = await lookupInvitation(admin, token);

    if (!invitation) {
      return (
        <Problem
          title="This invitation link isn't recognised"
          description="Open it again from the email, or ask the person who invited you to send a new one."
        />
      );
    }
    if (invitation.state === "finished") {
      return (
        <AuthCard
          title="Your account is already set up"
          description="You've finished joining, so this invitation isn't needed any more. Sign in with your email and password."
        >
          <Button asChild className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </AuthCard>
      );
    }
    if (invitation.state === "expired") {
      return (
        <Problem
          title="This invitation has expired"
          description={`Invitations last ${INVITE_LINK_DAYS} days. Ask the person who invited you to send a new one.`}
        />
      );
    }
    if (invitation.state === "revoked") {
      return (
        <Problem
          title="This invitation was cancelled"
          description="A newer one may have been sent to you. Check your inbox, or ask the person who invited you."
        />
      );
    }
    if (invitation.state === "closed") {
      return (
        <Problem
          title="This account isn't active"
          description="Ask an owner or admin at your organization to reactivate it."
        />
      );
    }

    // After the page is sent, so counting the view never slows it down.
    after(() => noteInvitationOpened(admin, invitation.id));
    if (error === "busy") notice = "Too many attempts. Wait a few minutes and press Continue again.";
    else if (error === "failed") notice = "Something went wrong signing you in. Press Continue to try again.";
  } else if (error !== undefined) {
    // A link from before invitations had their own codes: one use only.
    return (
      <Problem
        title="This invitation link can't be used"
        description="It may have expired or already been used. Ask the person who invited you to send a new one."
      />
    );
  }

  return (
    <AuthCard
      title="Welcome to Dossier"
      description="You've been invited to join your team. Continue to choose a password and finish setting up your account."
      footer={SIGN_IN}
    >
      <form action={acceptInvite} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {notice ? <AuthNotice tone="danger">{notice}</AuthNotice> : null}
        <AuthNotice>Continue on the device you want to use. You can come back to this link until you&apos;ve finished.</AuthNotice>
        <Button type="submit" className="w-full">
          Continue
        </Button>
      </form>
    </AuthCard>
  );
}
