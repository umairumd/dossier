# Organizations (multi-tenant Dossier)

Since Nov 2026 Dossier is a product any organization can use. Every
organization is isolated at the database, and one account can belong to
several organizations with a separate profile in each.

## The model

- **Account** = `auth.users` (an email and password, two-step sign-in).
- **Profile** = a person *in one organization* (`profiles`): role,
  department, reports, attendance, everything. `profiles.user_id` is the
  account behind it. The first organization an account joined has a profile
  whose id equals the account id (the signup trigger makes it so); any
  further membership gets its own profile id.
- **Active organization**, per browser session: the httpOnly cookie
  `dossier-org`, sent to Postgres on every request as the `x-dossier-org`
  header (`lib/supabase/server.ts`, `lib/organizations/session-org.ts`).
  It is a preference, never a grant: `current_organization_id()` and
  `getAuthUser()` only pick among the account's own memberships. Behind it,
  the account's last-used organization (`app_metadata.active_org` /
  `active_profile`, written on every switch) decides where a new sign-in
  lands; the proxy pins a session without the cookie to that. No token
  refresh is involved, and switching on one device leaves the others where
  they are (`20261130000005_session_organization.sql`).

```
current_organization_id()  the x-dossier-org header, else the active_org claim, else the first membership (members only)
current_profile_id()       the account's profile in that organization
current_profile_role()     that profile's role (null when inactive, archived, or two-step not entered)
in_my_org(profile_id)      "this profile is in the active organization" — the predicate for tables
                           that carry a profile id but no organization id
my_organization_ids()      every organization the account belongs to (the organizations policy)
```

In the app, `getAuthUser()` (lib/supabase/server.ts) returns `{ id, userId,
email }` where **`id` is the profile id** in the active organization and
`userId` the account. Everything that writes `author_id`, `profile_id`,
`actor_id`… uses `id`; only Supabase Auth calls use `userId`
(`lib/organizations/accounts.ts` maps a profile to its account for bans,
email changes and deletes, which reach the account only when this was its
last organization).

## Isolation

Every row-level policy carries the organization
(`supabase/migrations/20261130000001_multi_tenant_foundation.sql` rewrote
all 115): role-based rules ("owners read every report") are now "owners read
every report *of their organization*". Tables without an `organization_id`
column (daily_reports, leave_*, member_supervisors, …) are scoped through
`in_my_org(<profile column>)`. `organization_settings` is one row per
organization (key `organization_id`); `system_events` and `email_log`
carry the organization where it was known.

Server actions keep their own checks and use the service role only after
them; every query there filters by the acting profile's `organization_id`.

Auth-side reads (email, last sign-in, invited-at) go through the
service-role functions `account_emails(profile ids)` and
`account_summaries(profile ids)` (`20261130000002_account_lookups.sql`):
they answer only for the profiles asked about, never the whole platform.
`profiles.id` is the membership's own id (`20261130000003` dropped its old
key to `auth.users`; the account link is `profiles.user_id`).

## Flows

- **Sign-up** (`/signup`, on when `SIGNUPS_OPEN=true`): account +
  organization + owner profile, signed in at once. Rate-limited per address,
  honeypot field. Off by default: invitations keep working regardless.
- **Create organization** (account menu → New organization): any signed-in
  account starts another organization and becomes its owner
  (`createOrganization`, `lib/organizations/create.ts`: organization,
  settings row, owner profile, leave balance).
- **Switch** (account menu → Organizations): `switchOrganization()` checks
  membership, sets this session's cookie, records it as the account's
  last-used organization, goes home.
- **Invite an existing account** (People → Invite): when the email already
  has an account, a profile is created in this organization (no onboarding:
  they have a password) and the invitation link, on Continue, points the
  session (cookie and last-used) at this organization and signs them in here.
- **Lost membership**: a session whose active organization no longer has
  the account is repointed by `app/(app)/layout.tsx` to another membership
  (`/switching?org=` sets the cookie), sent to `/organizations/new` when it
  has none, or `/deactivated` when it is archived everywhere.

## Per-deployment

- The careers site hires for one organization (`HIRING_ORGANIZATION_ID`); an
  organization that wants its own careers site runs its own deployment.
- Cron routes loop over every organization.
- Error records without a known organization are visible only in Supabase.

## Signing out

Sign out ends this device's session only (`scope: "local"`) and clears the
organization cookie; Supabase's default would end every device's session.
Finishing a password reset still signs out everywhere, on purpose.
