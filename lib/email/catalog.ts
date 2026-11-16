import { firstName as firstNameOf } from "../helpers/text";
import type { EmailContent } from "./layout";
import type { EmailPriority, SendEmailInput } from "./send";

// Every email Dossier sends, described in one place.
//
// To add an email: add an entry to EMAILS with what it needs (its data), how
// urgent it is, and what it says. Then send it with sendMail() or
// sendMailToPeople() from lib/email/mailer.ts. The layout, the greeting, the
// footer, the daily cap, the "never twice" rule and the log are all handled
// for you, the same way for every email.
//
// This file is pure (no database, no network), so scripts/check-rules.ts
// builds every email from its sample on each push.

/** What every email is given besides its own data. */
export interface EmailContext {
  /** "Hi Sara," or "Hi there," when the name isn't known. */
  greeting: string;
  /** The app's address, no trailing slash. */
  site: string;
  /** The organization's name, when known. */
  organization: string | null;
}

interface BuiltEmail {
  subject: string;
  content: Omit<EmailContent, "organization">;
}

interface EmailDefinition<Data> {
  /**
   * "essential": the person is waiting for it and cannot carry on without it
   * (invitation, password reset). Never held back by the daily cap.
   * "normal": useful but not blocking. Skipped on a day that has hit the cap.
   */
  priority: EmailPriority;
  build: (data: Data, context: EmailContext) => BuiltEmail;
  /** When set, the same key is only ever sent once. `recipient` is the profile id, or the address. */
  dedupeKey?: (data: Data, recipient: string) => string;
  /** Example data: used by the checks and by `npm run email:test`. */
  sample: Data;
}

const define = <Data>(definition: EmailDefinition<Data>) => definition;

export const EMAILS = {
  /** Someone has been added to Dossier and needs to set a password. */
  invite: define<{ link: string; inviter: string | null; days: number }>({
    priority: "essential",
    build: ({ link, inviter, days }, { greeting, organization }) => ({
      subject: organization ? `You're invited to ${organization} on Dossier` : "You're invited to Dossier",
      content: {
        preview: "Choose a password to finish setting up your account.",
        heading: organization ? `Join ${organization} on Dossier` : "Join your team on Dossier",
        paragraphs: [
          greeting,
          `${inviter ?? "Your team"} has set up a Dossier account for you. Choose a password to finish and sign in.`,
        ],
        button: { label: "Set your password", url: link },
        note: `This link works for ${days} days, until you have finished setting up. If it has expired, ask ${inviter ?? "your admin"} to send a new one.`,
      },
    }),
    sample: { link: "https://example.com/accept-invite?token=inv_sample", inviter: "Sara Khan", days: 7 },
  }),

  /** Someone asked for a link to choose a new password. */
  password_reset: define<{ link: string; minutes: number }>({
    priority: "essential",
    build: ({ link, minutes }, { greeting }) => ({
      subject: "Reset your Dossier password",
      content: {
        preview: "Choose a new password for your Dossier account.",
        heading: "Reset your password",
        paragraphs: [
          greeting,
          "Someone asked to reset the password for your Dossier account. If it was you, use the button below to choose a new one.",
        ],
        button: { label: "Choose a new password", url: link },
        note: `This link works for ${minutes} minutes. If you didn't ask for this, you can ignore this email: your password stays the same.`,
      },
    }),
    sample: { link: "https://example.com/reset-password/confirm?token=rst_sample", minutes: 60 },
  }),

  /** Sent after a password was changed through a reset link. */
  password_changed: define<Record<string, never>>({
    priority: "essential",
    build: (_data, { greeting, site }) => ({
      subject: "Your Dossier password was changed",
      content: {
        preview: "If this was you, there is nothing to do.",
        heading: "Your password was changed",
        paragraphs: [
          greeting,
          "The password for your Dossier account has just been changed, and every device was signed out. If this was you, there is nothing more to do.",
          "If it wasn't you, reset your password now and tell an owner or admin at your organization.",
        ],
        button: { label: "Reset my password", url: `${site}/forgot-password` },
      },
    }),
    sample: {},
  }),

  /** An announcement or personal notice that asks for "I understand". */
  notice_ack: define<{ noticeId: string; kind: "announcement" | "personal"; title: string; authorName: string }>({
    priority: "normal",
    dedupeKey: ({ noticeId }, recipient) => `notice_ack:${noticeId}:${recipient}`,
    build: ({ noticeId, kind, title, authorName }, { greeting, site }) => {
      const personal = kind === "personal";
      return {
        subject: personal ? `${authorName} sent you a notice on Dossier` : `Please read: ${title}`,
        content: {
          preview: "Open Dossier to read it and confirm you've seen it.",
          heading: personal ? "You have a new notice" : title,
          paragraphs: [
            greeting,
            personal
              ? `${authorName} sent you a notice and asked you to confirm you've read it.`
              : `${authorName} posted an announcement and asked everyone it was sent to to confirm they've read it.`,
          ],
          button: { label: "Read and confirm", url: `${site}/announcements#notice-${noticeId}` },
          note: "You'll need to be signed in to Dossier. This reminder is sent once.",
        },
      };
    },
    sample: {
      noticeId: "00000000-0000-0000-0000-000000000000",
      kind: "announcement",
      title: "Office closed on Friday",
      authorName: "Sara Khan",
    },
  }),

  /** Something threw on the live site. Goes to ERROR_ALERT_EMAIL, once a day per error. */
  error_alert: define<{
    route: string;
    method: string;
    routeType?: string;
    message: string;
    digest?: string;
    /** YYYY-MM-DD, so the same error is emailed again on another day. */
    day: string;
  }>({
    priority: "normal",
    dedupeKey: ({ route, message, day }) =>
      `error_alert:${day}:${`${route}|${message}`.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id").slice(0, 140)}`,
    build: ({ route, method, routeType, message, digest }) => ({
      subject: `Dossier error on ${route}`,
      content: {
        preview: message,
        heading: "Something failed on the live site",
        paragraphs: [
          `Where: ${method} ${route}${routeType ? ` (${routeType})` : ""}`,
          `What: ${message}`,
          digest
            ? `Reference: ${digest}. Search the Vercel logs for this to see the full error.`
            : "The full error is in the Vercel logs.",
        ],
        note: "You get this once a day per error, however many times it happens.",
      },
    }),
    sample: { route: "/reports", method: "GET", routeType: "render", message: "Example failure", digest: "1234567890", day: "2026-11-20" },
  }),

  /** `npm run email:test`: proves the sending domain and key work. */
  test: define<{ from: string }>({
    priority: "essential",
    build: ({ from }, { site }) => ({
      subject: "Dossier email is working",
      content: {
        preview: "A test message from your Dossier setup.",
        heading: "Email is connected",
        paragraphs: [
          "This is a test message from Dossier. If you can read it, the sending domain and the API key are set up correctly.",
          `It was sent from ${from}.`,
        ],
        button: { label: "Open Dossier", url: site },
      },
    }),
    sample: { from: "Dossier <no-reply@example.com>" },
  }),
};

export type EmailType = keyof typeof EMAILS;
export type EmailData<T extends EmailType> = (typeof EMAILS)[T]["sample"];

export interface MailRecipient {
  email: string;
  /** Their full name, for the greeting. */
  name?: string | null;
  profileId?: string | null;
}

/** Turns a catalog entry and its data into the email that sendEmail() takes. */
export function composeEmail<T extends EmailType>(
  type: T,
  recipient: MailRecipient,
  data: EmailData<T>,
  where: { site: string; organizationId?: string | null; organizationName?: string | null },
): SendEmailInput {
  const definition = EMAILS[type] as unknown as EmailDefinition<EmailData<T>>;
  const organization = where.organizationName?.trim() || null;
  const built = definition.build(data, {
    greeting: `Hi ${firstNameOf(recipient.name ?? "") || "there"},`,
    site: where.site.replace(/\/$/, ""),
    organization,
  });
  const dedupeKey = definition.dedupeKey?.(data, recipient.profileId ?? recipient.email.trim().toLowerCase());
  return {
    to: recipient.email,
    type,
    priority: definition.priority,
    subject: built.subject,
    content: { ...built.content, organization: organization ?? undefined },
    organizationId: where.organizationId ?? null,
    profileId: recipient.profileId ?? null,
    // email_log allows 200 characters.
    dedupeKey: dedupeKey?.slice(0, 200),
  };
}
