import { firstName as firstNameOf } from "@/lib/helpers/text";
import { sendEmail } from "@/lib/email/send";
import { getSiteUrl } from "@/lib/helpers/site-url";
import type { createAdminClient } from "@/lib/supabase/admin";
import { INVITE_LINK_DAYS } from "@/lib/invites/state";
import { createInvitation } from "@/lib/invites/tokens";

// Invitation links. Server only (not a "use server" file): callers check
// that the requester is an owner or admin first.
//
// The link carries Dossier's own invitation code to /accept-invite (see
// lib/invites/tokens.ts and the invitations table). Opening the page does
// nothing; pressing Continue there signs the person in (lib/invites/accept.ts)
// and /onboarding asks for a password. The link works for INVITE_LINK_DAYS
// and stays good until the person has finished setting up, so link previews,
// mail scanners, a second click or a later invitation cannot break it.

type AdminClient = ReturnType<typeof createAdminClient>;

export async function createInviteLink(
  admin: AdminClient,
  params: { profileId: string; organizationId: string; createdBy: string | null; email: string },
): Promise<string | null> {
  const site = getSiteUrl().replace(/\/$/, "");
  const code = await createInvitation(admin, params);
  if (code) return `${site}/accept-invite?token=${encodeURIComponent(code)}`;

  // The invitations table could not be written (for example the migration
  // has not been run yet). Fall back to a Supabase one-time link, which works
  // once and for a shorter time, so inviting never stops working outright.
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: params.email });
  const token = data?.properties?.hashed_token;
  if (error || !token) {
    console.error("[invite] Could not create any sign-in link:", error?.message);
    return null;
  }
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
    /** Who is sending it, for the record. */
    createdBy: string | null;
    /** False = only make the link (for copying). */
    deliver: boolean;
  },
): Promise<InvitationOutcome> {
  const link = await createInviteLink(admin, {
    profileId: params.profileId,
    organizationId: params.organizationId,
    createdBy: params.createdBy,
    email: params.email,
  });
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
      note: `This link works for ${INVITE_LINK_DAYS} days, until you have finished setting up. If it has expired, ask ${inviter ?? "your admin"} to send a new one.`,
      organization: organization ?? undefined,
    },
  });
  return { link, emailSent: result.ok };
}
