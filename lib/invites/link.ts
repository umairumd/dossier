import { firstName as firstNameOf } from "@/lib/helpers/text";
import { sendEmail } from "@/lib/email/send";
import { getSiteUrl } from "@/lib/helpers/site-url";
import type { createAdminClient } from "@/lib/supabase/admin";

// Invitation links. Server only (not a "use server" file): callers check
// that the requester is an owner or admin first.
//
// The link carries a one-time sign-in token to /accept-invite. Opening that
// page does not use the token; pressing Continue there does (acceptInvite in
// lib/actions/auth.ts), then /onboarding asks for a password. This matters
// because WhatsApp, mail apps and security scanners fetch links to preview
// them, and a token spent on that fetch would leave a dead link.
// It is the same kind of token as a password reset, so one path covers the
// first invitation and every later "send it again". A new link replaces the one
// before it. How long it lasts is set in Supabase (Authentication > Providers
// > Email > Email OTP expiration); INVITE_LINK_HOURS is what the email says.

type AdminClient = ReturnType<typeof createAdminClient>;

export const INVITE_LINK_HOURS = 24;

export async function createInviteLink(admin: AdminClient, email: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  const token = data?.properties?.hashed_token;
  if (error || !token) {
    console.error("[invite] Could not create the sign-in link:", error?.message);
    return null;
  }
  const site = getSiteUrl().replace(/\/$/, "");
  return `${site}/accept-invite?token=${encodeURIComponent(token)}`;
}

export interface InvitationOutcome {
  /** Null when the link could not be made. */
  link: string | null;
  emailSent: boolean;
}

export async function sendInvitation(
  admin: AdminClient,
  params: {
    email: string;
    fullName: string;
    organizationId: string;
    organizationName: string | null;
    inviterName: string | null;
    profileId: string;
    /** False = only make the link (for copying). */
    deliver: boolean;
  },
): Promise<InvitationOutcome> {
  const link = await createInviteLink(admin, params.email);
  if (!link) return { link: null, emailSent: false };
  if (!params.deliver) return { link, emailSent: false };

  const organization = params.organizationName?.trim() || null;
  const inviter = params.inviterName?.trim() || null;
  const firstName = firstNameOf(params.fullName) || "there";
  const result = await sendEmail({
    to: params.email,
    type: "invite",
    priority: "essential",
    subject: organization ? `You're invited to ${organization} on Dossier` : "You're invited to Dossier",
    organizationId: params.organizationId,
    profileId: params.profileId,
    content: {
      preview: "Choose a password to finish setting up your account.",
      heading: organization ? `Join ${organization} on Dossier` : "Join your team on Dossier",
      paragraphs: [
        `Hi ${firstName},`,
        `${inviter ?? "Your team"} has set up a Dossier account for you. Choose a password to finish and sign in.`,
      ],
      button: { label: "Set your password", url: link },
      note: `This link works once and expires in ${INVITE_LINK_HOURS} hours. If it has expired, ask ${inviter ?? "your admin"} to send a new one.`,
      organization: organization ?? undefined,
    },
  });
  return { link, emailSent: result.ok };
}
