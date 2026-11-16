# Two-step sign-in

After the password, Dossier asks for a 6-digit code from an authenticator app
(Google Authenticator, Authy, 1Password). It uses Supabase Auth's built-in
support, which is free.

## For each person

Settings > Two-step sign-in > Turn on. Scan the QR code, type the code the
app shows. Other devices are signed out. From then on every sign-in asks for
a code.

## How it is enforced

- **The app.** `lib/supabase/proxy.ts` sends a session that has only given a
  password to `/mfa` before any page, server action or API route runs. It
  knows from the token: `app_metadata.two_step` (kept in step by
  `lib/actions/mfa.ts`) and the `aal` claim.
- **The database.** `current_profile_role()` returns null for a session that
  has not entered its code when the account has two-step sign-in on
  (migration `20261118000001`). A stolen password used directly against the
  database gets no role-based access.

## Requiring it for owners and admins

Set `MFA_REQUIRED_FOR_ADMINS=true` in Vercel and redeploy. Owners and admins
without it are sent to `/mfa/setup` on their next page load. Turn it on only
after each of them has set it up, so nobody is surprised mid-task. While it
is on, owners and admins cannot turn their own off.

## Someone lost their phone

An owner or admin opens the person's row menu on Employees and chooses
**Reset two-step sign-in**. Only an owner can do it for an owner.

If the only owner is locked out: Supabase dashboard > Authentication > Users
> the user > remove their MFA factors. Then they sign in with their password.
