# Dossier — Email

How email is set up and how to send one from code. Added Nov 2026.

## One sender, one path

Every email Dossier sends goes out through Resend from the app itself, and
every one takes the same path:

| Step | File | What it does |
|---|---|---|
| What the email says | `lib/email/catalog.ts` | One entry per email: its data, how urgent it is, its words |
| Who gets it | `lib/email/mailer.ts` | `sendMail()` for one person, `sendMailToPeople()` for a group |
| Getting it out | `lib/email/send.ts` | Daily cap, "never twice", one request for a group, one retry, the log |
| How it looks | `lib/email/layout.ts` | The one layout: logo, heading, paragraphs, one button, footer |

Supabase Auth no longer sends anything in normal use. Its custom SMTP and
Reset Password template stay set up only as a fallback (used if the
`password_resets` migration has not been run).

Resend's free plan allows 3,000 emails a month and 100 a day. The app's own
cap for non-urgent email defaults to 80, which leaves room for invitations
and password resets.

## Setup

1. **Resend → Domains.** Add `my.inomadigital.com` (the app's own address,
   so company mail on `inomadigital.com` keeps a separate reputation). Add
   the DNS records Resend lists and wait until the domain shows Verified.
2. **Resend → API Keys.** Create two keys with sending access only: one for
   the app, one for Supabase.
3. **Vercel → Environment Variables** (Production and Preview):
   - `RESEND_API_KEY`: the app's key
   - `EMAIL_FROM`: `Dossier <no-reply@my.inomadigital.com>`
   - `EMAIL_REPLY_TO` (optional): an inbox someone reads
   - `SITE_URL`: `https://my.inomadigital.com`, so links in emails point at
     the real address and not a Vercel deployment URL
4. **Supabase → Authentication → Emails → SMTP Settings.** Enable custom SMTP:
   host `smtp.resend.com`, port `465`, username `resend`, password = the
   Supabase key from step 2, sender `no-reply@my.inomadigital.com`, name
   `Dossier`.
5. **Supabase → Authentication → URL Configuration.** Site URL
   `https://my.inomadigital.com`; redirect URLs
   `https://my.inomadigital.com/**` and `http://localhost:3000/**`.
6. **Supabase → Authentication → Emails → Reset Password.** Paste the
   template below.
7. Run migration `20261116000001_email_log.sql`.
8. Test: `npm run email:test -- you@example.com`, then request a password
   reset for a non-admin account.

## Reset password template (fallback only)

Subject: `Reset your Dossier password`

```html
<h2>Reset your password</h2>
<p>Someone asked to reset the password for your Dossier account. If it was you, use the button below. The link works once and expires in an hour.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password">Set a new password</a></p>
<p>If you didn't ask for this, you can ignore this email. Your password stays the same.</p>
```

The link must go to `/auth/confirm` with `token_hash` (see
`app/auth/confirm/route.ts`); the default `{{ .ConfirmationURL }}` does not
work with this app's server-side sessions.

## Adding a new email

1. Add an entry to `EMAILS` in `lib/email/catalog.ts`:

```ts
leave_decided: define<{ date: string; approved: boolean }>({
  priority: "normal",
  // Optional: the same key is only ever sent once.
  dedupeKey: ({ date }, recipient) => `leave_decided:${recipient}:${date}`,
  build: ({ date, approved }, { greeting, site }) => ({
    subject: approved ? "Your leave was approved" : "Your leave was not approved",
    content: {
      heading: approved ? "Leave approved" : "Leave not approved",
      paragraphs: [greeting, `Your leave for ${date} was ${approved ? "approved" : "not approved"}.`],
      button: { label: "Open Dossier", url: `${site}/attendance` },
    },
  }),
  sample: { date: "21 Nov", approved: true },
}),
```

2. Send it:

```ts
import { after } from "next/server";
import { sendMail, sendMailToPeople } from "@/lib/email/mailer";

// One person
after(() =>
  sendMail("leave_decided", { email, name: person.full_name, profileId: person.id }, { date, approved }, { organizationId }),
);

// A group: addresses are looked up in one query and sent in one request
after(() => sendMailToPeople("notice_ack", people, { noticeId, kind, title, authorName }, { organizationId }));
```

That is all. The greeting ("Hi Sara,"), the footer, the log row, the cap and
the retry come with it, and `npm run check` builds the new email from its
`sample` on every push (subject length, escaping, links stay on the site).

Rules:

- Server only. Never import `lib/email/*` from a client component or export
  it from a `"use server"` file.
- Sending never throws and should never block: wrap it in `after()`.
- `priority: "essential"` only when the person is stuck without the email
  (invitation, password reset). Everything else is `normal` and stops for the
  day at `EMAIL_DAILY_CAP` (default 80).
- Give anything that could be triggered twice a `dedupeKey`.
- A group of more than 40 is not emailed at all unless `maxRecipients` says
  otherwise, so one post can't spend the day's allowance.
- Email is for things a person needs while they are not in the app.
  Everything else stays an in-app notification.

## What is sent today

| Type | When | Priority |
|---|---|---|
| `invite` | Someone is invited, or their invitation is emailed again | essential |
| `password_reset` | Someone asks for a reset link | essential |
| `password_changed` | A password was changed through a reset link | essential |
| `notice_ack` | An announcement or notice that needs "I understand" | normal, once per person |
| `error_alert` | Something threw on the live site (to `ERROR_ALERT_EMAIL`) | normal, once a day per error |
| `test` | `npm run email:test -- you@example.com` | essential |

## Invitations

Inviting someone creates their account and emails a link
(`lib/invites/link.ts`) to `/accept-invite`. The link carries Dossier's own
invitation code, recorded in the `invitations` table (only a fingerprint of
the code is stored).

- It works for 7 days (`INVITE_LINK_DAYS`), and until the person has
  finished setting up their account.
- Opening the page uses nothing. Pressing Continue signs the person in and
  can be pressed again: the Supabase sign-in token is created and used inside
  that one request (`lib/invites/accept.ts`), so link previews, mail scanners,
  a second click or a later invitation cannot break the link.
- Once setup is finished every link for that person says "your account is
  already set up" and points to sign in.
- Invitations > row menu: "Email invitation again", "Get a new link" (earlier
  links keep working) and "Cancel their links" (for an invitation sent to the
  wrong place). Changing someone's email cancels their links.
- The Link column shows whether the newest link has been opened, is being
  used, has expired, or failed (hover for the reason).

Links sent before this change are Supabase one-time tokens and still work
once, within Supabase's Email OTP expiration. That setting now only matters
for those old links.

## Looking up what was sent

`email_log` has one row per attempt: recipient, type, status (`sent`,
`failed`, `skipped_cap`, `skipped_config`), the provider id and any error.
Owners and admins can read it; only the server writes it.

## Notices that need acknowledging

When an announcement is posted with "Must acknowledge" on, or a personal
notice is sent, each recipient gets one email with a "Read and confirm"
button (`lib/notices/email.ts`). Nothing else about announcements is emailed.

- Priority is `normal`, so on a day that has reached `EMAIL_DAILY_CAP` these
  are skipped and invitations still go out.
- Each person is emailed about a notice once (`dedupeKey`).
- A post that reaches more than 40 people is not emailed at all, so one
  company-wide post can't spend the day's allowance.

## Password reset links

"Forgot password" emails a link (`lib/resets/request.ts`) to
`/reset-password/confirm`. Like an invitation, the link carries Dossier's own
code, recorded in the `password_resets` table (only a fingerprint is stored).

- It works for 60 minutes (`RESET_LINK_MINUTES`).
- Opening the page uses nothing, and neither does pressing Continue. The
  link is used up only when a new password is saved; that closes every reset
  link the person has, signs out every device and sends them a "your
  password was changed" email.
- Asking again sends a new link; earlier ones keep working for their hour.
  One account gets at most 3 reset emails an hour.
- The screen says the same thing whether or not the address has an account,
  and deactivated or archived accounts are sent nothing.

Links sent before this change (Supabase tokens through `/auth/confirm`)
still work once.
