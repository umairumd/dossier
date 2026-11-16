# Dossier — Email

How email is set up and how to send one from code. Added Nov 2026.

## Two senders, one provider

Both go out through Resend, from the same domain.

| Who sends | What | Configured in |
|---|---|---|
| Supabase Auth | Password reset (later: invitation links) | Supabase dashboard, custom SMTP |
| The app (`lib/email/send.ts`) | Everything else | `RESEND_API_KEY`, `EMAIL_FROM` |

Resend's free plan allows 3,000 emails a month and 100 a day. Emails sent by
Supabase Auth count toward that but are not in `email_log`, which is why the
app's own cap defaults to 80, not 100.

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

## Reset password template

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

## Sending from code

```ts
import { after } from "next/server";
import { sendEmail } from "@/lib/email/send";

after(() =>
  sendEmail({
    to: person.email,
    type: "leave_decided",
    subject: "Your leave request was approved",
    organizationId: orgId,
    profileId: person.id,
    content: {
      heading: "Leave approved",
      paragraphs: ["Your leave for 21 Nov was approved."],
      button: { label: "Open Dossier", url: `${getSiteUrl()}/attendance` },
    },
  }),
);
```

Rules:

- Server only. Never import `lib/email/send.ts` from a client component or
  export it from a `"use server"` file.
- It never throws and never blocks: wrap it in `after()`.
- `priority: "essential"` only for invites and sign-in. Everything else is
  `normal` and stops for the day at `EMAIL_DAILY_CAP` (default 80).
- Give scheduled emails a `dedupeKey` (for example
  `report_reminder:<profile id>:<date>`) so a retry never sends twice.
- Email is for things a person needs while they are not in the app.
  Everything else stays an in-app notification.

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
for those old links and for password reset links.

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

The reset email still comes from Supabase Auth and still points at
`/auth/confirm?token_hash=…&type=recovery`. That route no longer uses the
token: it passes it to `/reset-password/confirm`, where pressing Continue
does. Mail apps and link previews that open the link can't spend it.
