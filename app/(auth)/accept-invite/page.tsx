import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { AuthCard, AuthNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { acceptInvite } from "@/lib/actions/auth";
import { firstName } from "@/lib/helpers/text";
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
const SIGN_IN = (
  <>
    Already have an account? <Link href="/login">Sign in</Link>
  </>
);
const ASK_ADMIN = "Ask your administrator to send you a new invitation.";

function Problem({ title, description }: { title: string; description: string }) {
  return <AuthCard title={title} description={description} footer={SIGN_IN} />;
}

function validUntil(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric" });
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
        description={`Part of the link is missing. Open it again from your invitation email. ${ASK_ADMIN.replace("Ask", "If that doesn't work, ask")}`}
      />
    );
  }

  let notice: string | null = null;
  let title = "You're invited to Dossier";
  let description = "Set up your account to join your team. It takes about two minutes.";
  let note = "For your security, this link can be used once.";

  if (isInviteCode(token)) {
    const admin = createAdminClient();
    const invitation = await lookupInvitation(admin, token);

    if (!invitation) {
      return (
        <Problem
          title="We couldn't verify this invitation"
          description={`The link may be incomplete or mistyped. Open it again from your invitation email. ${ASK_ADMIN.replace("Ask", "If that doesn't work, ask")}`}
        />
      );
    }
    if (invitation.state === "finished") {
      return (
        <AuthCard
          title="Your account is already set up"
          description="This invitation has been accepted. Sign in with your email and password to continue."
        >
          <Button asChild className="w-full">
            <Link href="/login">Sign in</Link>
          </Button>
        </AuthCard>
      );
    }
    if (invitation.state === "expired") {
      return (
        <Problem
          title="This invitation has expired"
          description={`Invitations are valid for ${INVITE_LINK_DAYS} days. ${ASK_ADMIN}`}
        />
      );
    }
    if (invitation.state === "revoked") {
      return (
        <Problem
          title="This invitation is no longer valid"
          description="It was cancelled by your administrator. If you received a newer invitation, use that one instead."
        />
      );
    }
    if (invitation.state === "closed") {
      return (
        <Problem
          title="This account is inactive"
          description="Contact your organization's administrator to restore access."
        />
      );
    }

    // After the page is sent, so counting the view never slows it down.
    after(() => noteInvitationOpened(admin, invitation.id));
    const name = firstName(invitation.fullName);
    title = name ? `Welcome, ${name}` : "Welcome to Dossier";
    description = invitation.organizationName
      ? `You've been invited to join ${invitation.organizationName} on Dossier. Set up your account to get started. It takes about two minutes.`
      : description;
    note = `This invitation is valid until ${validUntil(invitation.expiresAt)}. You can return to this link until your account is set up.`;
    if (error === "busy") notice = "Too many attempts. Please wait a few minutes and try again.";
    else if (error === "failed") notice = "We couldn't start your session. Please try again.";
  } else if (error !== undefined) {
    // A link from before invitations had their own codes: one use only.
    return (
      <Problem
        title="This invitation is no longer valid"
        description={`It has expired or has already been used. ${ASK_ADMIN}`}
      />
    );
  }

  return (
    <AuthCard title={title} description={description} footer={SIGN_IN}>
      <form action={acceptInvite} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {notice ? <AuthNotice tone="danger">{notice}</AuthNotice> : null}
        <Button type="submit" className="w-full">
          Set up my account
        </Button>
        <p className="text-center text-xs text-muted-foreground">{note}</p>
      </form>
    </AuthCard>
  );
}
