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
  /** An applicant sent an application through the careers site. */
  application_received: define<{ role: string; applicationId: string }>({
    priority: "normal",
    build: ({ role }, { greeting, organization }) => ({
      subject: `We received your application${organization ? ` to ${organization}` : ""}`,
      content: {
        preview: `Thanks for applying for ${role}.`,
        heading: "Application received",
        paragraphs: [
          greeting,
          `Thanks for applying for ${role}${organization ? ` at ${organization}` : ""}. Our team reviews every application.`,
          "If you're shortlisted, we'll contact you on WhatsApp or by email. There's nothing else you need to do for now.",
        ],
        note: "You're receiving this because this address was used to apply. If that wasn't you, you can ignore this email.",
      },
    }),
    dedupeKey: ({ applicationId }) => `application_received:${applicationId}`,
    sample: { role: "Video Editor", applicationId: "00000000-0000-0000-0000-000000000000" },
  }),

  /** Someone has been added to Dossier and needs to set a password. */
  invite: define<{ link: string; inviter: string | null; days: number }>({
    priority: "essential",
    build: ({ link, inviter, days }, { greeting, organization }) => ({
      subject: organization ? `You're invited to ${organization} on Dossier` : "You're invited to Dossier",
      content: {
        preview: "Set up your account to get started.",
        heading: organization ? `Join ${organization} on Dossier` : "Join your team on Dossier",
        paragraphs: [
          greeting,
          `${inviter ?? "Your administrator"} has invited you to join ${organization ? `${organization} on Dossier` : "Dossier"}, where your team shares daily reports, tasks, attendance and announcements.`,
          "Set up your account to get started. It takes about two minutes.",
        ],
        button: { label: "Accept invitation", url: link },
        note: `This invitation is valid for ${days} days. If it expires, ask ${inviter ?? "your administrator"} to send a new one.`,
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
        preview: "Use this link to choose a new password.",
        heading: "Reset your password",
        paragraphs: [
          greeting,
          "We received a request to reset the password for your Dossier account. Use the button below to choose a new one.",
        ],
        button: { label: "Reset password", url: link },
        note: `This link expires in ${minutes} minutes. If you didn't request a password reset, you can safely ignore this email and your password will not change.`,
      },
    }),
    sample: { link: "https://example.com/reset-password/confirm?token=rst_sample", minutes: 60 },
  }),

  /** Sent after a password was changed, through a reset link or in Settings. */
  password_changed: define<Record<string, never>>({
    priority: "essential",
    build: (_data, { greeting, site }) => ({
      subject: "Your Dossier password was changed",
      content: {
        preview: "If you made this change, no action is needed.",
        heading: "Your password was changed",
        paragraphs: [
          greeting,
          "The password for your Dossier account was just changed, and your other devices have been signed out. If you made this change, no action is needed.",
          "If you didn't make this change, reset your password immediately and let your administrator know.",
        ],
        button: { label: "Reset password", url: `${site}/forgot-password` },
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
          preview: "Open Dossier to read it and confirm you've read it.",
          heading: personal ? "You have a new notice" : title,
          paragraphs: [
            greeting,
            personal
              ? `${authorName} sent you a notice on Dossier and asked you to confirm that you've read it.`
              : `${authorName} posted an announcement on Dossier that needs your acknowledgement.`,
          ],
          button: { label: "Read and confirm", url: `${site}/announcements#notice-${noticeId}` },
          note: "You'll need to sign in to Dossier to read it. You will only receive this email once.",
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

  /** File storage is nearly full. Goes to the owners, once a month per level. */
  storage_warning: define<{
    level: "warning" | "critical" | "full";
    percent: number;
    used: string;
    limit: string;
    /** YYYY-MM, so a level that is still true next month is mentioned again. */
    month: string;
  }>({
    priority: "normal",
    dedupeKey: ({ level, month }, recipient) => `storage_warning:${level}:${month}:${recipient}`,
    build: ({ level, percent, used, limit }, { greeting, site, organization }) => {
      const full = level === "full";
      return {
        subject: full ? "Dossier file storage is full" : `Dossier file storage is ${percent}% full`,
        content: {
          preview: full ? "New uploads are paused until space is freed." : `${used} of ${limit} is in use.`,
          heading: full ? "File storage is full" : "File storage is filling up",
          paragraphs: [
            greeting,
            `${organization ?? "Your organization"} is using ${used} of its ${limit} of file storage on Dossier.`,
            full
              ? "New uploads are paused. Everything already stored keeps working. Remove files you no longer need to make room."
              : level === "critical"
                ? "There is very little room left. When it runs out, new uploads stop until space is freed."
                : "Nothing has stopped. This is an early notice so there is time to tidy up.",
          ],
          button: { label: "Open Files", url: `${site}/files` },
          note: "Nothing is deleted automatically. You get this at most once a month for each level.",
        },
      };
    },
    sample: { level: "warning", percent: 82, used: "7.4 GB", limit: "9 GB", month: "2026-11" },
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

  /** An invoice for a client, with a link to the PDF. */
  invoice: define<{ number: string; total: string; dueOn: string | null; link: string; message: string | null; invoiceId: string; attempt: number }>({
    priority: "essential",
    build: ({ number, total, dueOn, link, message }, { greeting, organization }) => ({
      subject: `Invoice ${number}${organization ? ` from ${organization}` : ""}`,
      content: {
        preview: `${total}${dueOn ? `, due ${dueOn}` : ""}.`,
        heading: `Invoice ${number}`,
        paragraphs: [
          greeting,
          message?.trim() || `Please find invoice ${number} for ${total}${dueOn ? `, due on ${dueOn}` : ""}.`,
          "The button below opens the invoice as a PDF. Payment details are on it.",
        ],
        button: { label: "Open the invoice", url: link },
        note: "If you have a question about this invoice, reply to this email.",
      },
    }),
    dedupeKey: ({ invoiceId, attempt }) => `invoice:${invoiceId}:${attempt}`,
    sample: { number: "INV-2026-001", total: "PKR 150,000.00", dueOn: "15 Dec 2026", link: "https://example.com/i/abc", message: null, invoiceId: "00000000-0000-0000-0000-000000000000", attempt: 1 },
  }),

  /** A proposal or agreement for a client, with a link to the PDF. */
  document: define<{ kind: string; title: string; link: string; message: string | null; documentId: string; attempt: number }>({
    priority: "essential",
    build: ({ kind, title, link, message }, { greeting, organization }) => ({
      subject: `${kind}: ${title}${organization ? ` — ${organization}` : ""}`,
      content: {
        preview: `${kind} from ${organization ?? "us"}.`,
        heading: title,
        paragraphs: [
          greeting,
          message?.trim() || `Please find our ${kind.toLowerCase()} "${title}" at the button below.`,
        ],
        button: { label: `Open the ${kind.toLowerCase()}`, url: link },
        note: "Reply to this email with any questions or changes.",
      },
    }),
    dedupeKey: ({ documentId, attempt }) => `document:${documentId}:${attempt}`,
    sample: { kind: "Proposal", title: "Social media management", link: "https://example.com/d/abc", message: null, documentId: "00000000-0000-0000-0000-000000000000", attempt: 1 },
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
