# Dossier — Feature Map

What is built today, where it lives, and who sees it. Use this before starting
a feature to check whether it (or most of it) already exists. Updated Oct 12,
2026; update it in the same commit when a feature lands or changes.

Related: [ARCHITECTURE.md](ARCHITECTURE.md) (how the app is put together),
[PERFORMANCE.md](PERFORMANCE.md) (how pages load data),
[PERMISSIONS.md](PERMISSIONS.md) (role rules), [UI_GUIDELINES.md](UI_GUIDELINES.md)
and [design/PLAN.md](design/PLAN.md) (design system). `DATABASE.md` and
`PRODUCT.md` describe the September state; `supabase/migrations/` is the
source of truth for the schema.

Roles: owner > admin > manager > member. A member can also be a supervisor
(`member_supervisors`), which unlocks the team pages for the people they
supervise.

## Organizations

Dossier is multi-tenant: any company can sign up (`/signup`, when
`SIGNUPS_OPEN=true`), a signed-in account can create more organizations and
switch between them from the account menu, and an invitation to an email
that already has an account adds that person to the organization without a
second sign-up. Everything below is per organization. Details, claims and
the isolation rules: `docs/ORGANIZATIONS.md`.

## Navigation by role

| Page | Route | Who |
|---|---|---|
| Home | `/` | everyone (dashboard differs per role, see below) |
| Reports: Mine · Team · Everyone | `/reports`, `/reports/team`, `/reports/all` | reporting staff · managers and supervisors · owner, admin |
| Activity | `/activity` | everyone (scope differs per role) |
| People: My team · Everyone · Org chart · Birthdays · Invitations | `/people/team`, `/people`, `/people/org-chart`, `/people/birthdays`, `/people/invitations` | managers and supervisors · owner, admin (the last four) |
| Employee profile | `/people/[id]` | owner, admin, managers and supervisors (scoped) |
| Attendance | `/attendance` | everyone (members their own month; managers and supervisors also their team) |
| Clients: Active · Prospects · Paused · Archived | `/clients`, `/clients/prospects`, `/clients/paused`, `/clients/archived` | owner, admin; members with Clients "all", and anyone on a client's crew |
| Client: Overview · Intake · Files · Feedback · Invoices · Proposals · Vault · Activity | `/clients/[id]`, `/clients/[id]/intake`, … | whoever can see the client; Invoices: leaders, Finance, or the crew's invoices switch; Vault: leaders or the crew's vault switch |
| Invoices: Open · Drafts · Paid · Void, editor | `/invoices`, `/invoices/drafts`, `/invoices/paid`, `/invoices/void`, `/invoices/new`, `/invoices/[id]` | leaders, Finance, and crew members with the invoices switch (their clients) |
| Proposals (and agreements): In progress · Accepted · Archived, editor | `/documents`, `/documents/accepted`, `/documents/archived`, `/documents/[id]` | everyone who sees a client (their clients) |
| Organization: General · Departments · Report templates · Handbook · Storage · System log | `/organization`, `/organization/departments`, `/organization/files`, `/organization/system-log`, `/organization/templates` | owner, admin |
| Settings | `/settings` | everyone |

Old `/admin/*`, `/manager/*` and `/supervisor/*` routes, and the pre-Nov-2026
`/team-reports`, `/track-reports`, `/team`, `/employees`, `/birthdays`,
`/invitations`, `/departments`, `/files` and `/activity/system`, only redirect to the
pages above. `/dev/skeletons/<route>` shows a route's loading state in
development (404 in production).

## Home

- **Dashboards**: `components/dashboard/{admin,manager,employee}-dashboard.tsx`.
  Each card is its own async section inside a `Suspense` boundary; all cards
  sit inside the hero's boundary so the hero appears first.
- **Hero** (`dashboard-hero.tsx`): buddy, greeting, figures, today's report
  written inline, Your progress tile, team/company tile (managers, admins),
  For You notifications. Stays behind its skeleton until hydrated, because
  buddies are drawn on a canvas in the browser.
- **Your progress** (`hero-progress-tile.tsx`): next two wearable unlocks,
  new-unlock card, and four stat tiles (day streak, submission rate, on time,
  reports). Spans the hero for members (no team tile).
- **Team / Company today** (`hero-team-tile.tsx`): ring on desktop, bar on
  phones; opens a full team view in place.
- **For You** (`hero-for-you.tsx`): last 7 days of uncleared notifications,
  one column, repeats of the same notice collapsed into one row.
- Cards below the hero: completion line chart (manager, admin), Departments
  card with a date stepper (admin), Team highlights (manager), 30-day strip and
  recent reports (member), shortcut cards (admin), activity card (all).

## Reports

- **Who counts toward reporting**: active, onboarded, not archived, and not
  excluded with the "Exclude from reporting" toggle (`is_reporting`). No role
  is exempt: owners, admins, managers and supervisors count unless the toggle
  excludes them. Every roster and completion figure applies the same filter,
  `REPORTING_MATCH` (`lib/supabase/queries/reporting-rule.ts`). Excluded
  people don't see the report tile in the hero or My Reports in the sidebar;
  `/reports` still opens their history (old links, comment notifications).

- **Writing**: inline in the hero and on My Reports
  (`components/reports/today-report.tsx`, `dynamic-report-form.tsx`). One
  report per person per day (database constraint). Today's report can be
  edited (`updateDailyReport`), only on the same day.
- **Templates**: `report_templates` + `template_fields`; six field types
  (textarea, text, number, select, checkbox, url). Resolution order:
  individual, then first department (by name) with a template, then the org
  default (`resolveTemplate`). Archived templates stay readable for old reports.
- **Answers** live in `daily_reports.field_responses`, keyed by field key.
  Reports edited before Oct 12, 2026 were saved by field id; read answers
  with `fieldResponse()` (`lib/reports/field-response.ts`), never by indexing
  directly.
- **History lists** (My Reports and both employee profile views) all page
  through `getReportsForAuthor`, 10 per page (`REPORT_PAGE_SIZE`), with
  `ReportHistoryPagination`. Day rosters (Track Reports for admins, Team
  Reports for managers/supervisors) show everyone for one date. The home card
  shows the last 5 with a link to My Reports.
- **Reader**: `ReportDetailSheet` with previous/next, comments, edit link for
  your own report today. Lists load their reports' comments with the list
  (`getCommentsForReports`), so the sheet opens with comments in place; the
  hero passes comment counts, neighbours are fetched in the background, and
  fetched comments are kept for the session.
- **Comments**: whoever can open a report can comment on it, the author
  included (RLS: `report_comments_*_when_report_visible`, Nov 2026). Posting
  notifies the author, the admins and everyone who commented before, and
  logs activity. Authors delete their own; owners and admins delete any.
- **Thumbs up** (`report_reactions`, Nov 2026): one per person per report,
  from anyone who can see the report, never on your own. Shown as a chip on
  the row (Team, Everyone, and as a count on Mine) and in the reader
  (`ThumbsUpButton`); the first one from each person notifies the author
  (`report_reaction`) and logs `report_reacted`. Lists load them with the
  comments (`getReactionsForReports`); a reader opened elsewhere fetches its own.
- **Stats** (`lib/helpers/report-stats.ts`, `computeReportStats`): current
  streak skips non-working days and neutral attendance (leave, holiday,
  weekly off), breaks on absence; 30-day submission rate counts only expected
  working days since the person joined (`joinedOn`); a separate tenure rate
  covers the whole time since joining. Both profile views pass the same inputs.

## Attendance and leave

- **Page** (`app/(app)/attendance/page.tsx`): members see their own month
  calendar; managers and supervisors see their own calendar plus a read-only
  team grid without balance/fines columns and without check-in times; owners
  and admins get the full editable grid with balance and fines.
- **Grid** (`components/attendance/attendance-grid.tsx`): status per day,
  popover editor (admins), remote employees marked present from reports,
  holiday and day-off headers, monthly stats card on phones.
- **Leave**: requests are approved/rejected by admins; approving updates both
  ledgers (`profiles.leave_balance` and `leave_balances.total_used`) through
  `adjustLeaveLedgers`. Monthly accrual (+2) runs from pg_cron and can be run
  by hand.
- **Manual adjustments** (`adjustLeaveBalance`): need a reason; saved in
  `leave_balance_adjustments`, shown under Leave balance on the profile (admins
  see all, people see their own), logged as `leave_balance_adjusted` activity
  and sent to the employee as a notification. Managers never see teammates'
  adjustments.
- **Shifts**: full-time / part-time morning / evening, assigned on the
  employee profile; check-in times recorded by admins.

## People and organization

- **Employees** (`/people`, admins): table and org chart, invite with a
  emailed one-time link (`lib/invites/link.ts`, resend or copy a new link from
  Invitations), edit, deactivate, archive, restore. Last seen is
  written on page loads (at most every 5 minutes).
- **Employee profile** (`/people/[id]`): admins get
  `AdminEmployeeProfile` (service role, `requireAdminUser`); managers and
  supervisors get `TeamEmployeeProfile` (RLS decides). Hero, assignments,
  details, leave balance, and report history, which streams in on its own
  (`profile-report-history.tsx`).
- **Departments**: managers, templates, members, completion chart.
- **My team** (`/people/team`): card grid of the people you manage or supervise.
- **Birthdays** (`/people/birthdays`): list of dates; hourly cron
  `app/api/cron/birthdays` sends one birthday notification per person per day.
- **Organization settings**: time zone, report deadline, working days,
  attendance rules (fines, shifts, leave).

## Clients (the agency side, Nov 2026)

What used to be AgencyOS, rebuilt inside Dossier. Access is a grant on a
member's profile (Assignments card → Clients: none, assigned clients, all
clients; plus Finance and Proposals switches); owners and admins see
everything. `lib/clients/access.ts` is the one gate: `clientContext()`,
`gateClient()`, `canSeeSensitive()` (leaders and the client's account
managers: pricing, internal notes, the vault).

- **Directory** `/clients`: status tabs, search, health, crew, last
  activity, overdue count; row menu moves status with Undo. New client
  dialog (basics + crew, who join as leads and get a `client_assigned`
  notification).
- **Crew** (header → Crew · N): who works on the client, Lead or Member,
  and per person the Vault and Invoices switches (`components/clients/
  crew-dialog.tsx`). Read-only for people who can't change it.
- **Vault page** `/vault` (sidebar, for anyone with Vault on a client):
  every login they may open, grouped by client, one search; same two-step
  and logging as the client's tab.
- **Client page** (rebuilt Dec 2026, plan in the vault's CLIENTS-PLAN.md):
  header (status, health, contact pills, crew), then tabs.
  *Overview*: pinned updates; Needs attention (overdue invoices, late
  deliverables, stale feedback, no service, proposals waiting, profile gaps,
  no lead); the **Briefing** for the viewer's discipline (pinned and
  discipline rules, brand, voice, channels, technical or audience facts,
  their deliverables this month) with "I've read it", asked again whenever
  the brand kit or a pinned rule changes (`clients.briefing_updated_at`);
  This month's progress per plan; Recent activity with a quick update box.
  Rail: Money, Crew (with who has read the briefing), Profile completeness
  (11 checks), Contacts.
  *Work*: the month's deliverables (stage To do → In progress → Internal
  review → With the client → Changes asked → Approved → Delivered, owner,
  due date, revision count; "Changes asked" counts a round), month
  switcher, "Make N from the plans", one-off deliverables; Services and
  plans (type, status, dates, lead, price for billers; each plan: what, how
  many a week/month/once, discipline, channels, specs, who does it).
  Deliverables are tasks (`tasks.client_id/service_id/plan_id/period/
  plan_seq/stage/revisions`), made from the plans by the nightly cron on
  the org's month and on demand, never twice (unique plan slot); moving a
  task on a Tasks board moves its stage and the other way round.
  *Brand*: logos and files (`client_brand` storage owner, 40 max), colour
  swatches (click to copy), typography, voice (do/don't), imagery, links;
  one versioned document (`client_brand`, `client_brand_versions`), saves
  refused when someone saved in between, any version restorable.
  *Profile*: Rules and preferences (per discipline, pinnable, people with
  that discipline notified), Contacts (role, reach by, what they approve,
  main contact synced to the client's fields for invoices), Channels
  (platform, handle, link, posting, the vault login by name), and the
  profile sections (`lib/clients/sections.ts`: business, engagement,
  audience, competitors, content, technical, pricing, internal; versioned,
  concurrent edits refused). Visual brand, social profiles, contacts and
  services moved out of the sections in migration 20261201000002.
  *Activity*: the client's timeline (`client_events`, always written, also
  for owners who muted the org feed): day groups, milestones, repeated
  edits folded with their diff, filters by kind, person and date, cursor
  paging. Updates (`client_notes`: general, meeting, client feedback,
  strategy, branding, scope change) with files, @mentions (notified) and
  "notify the crew"; pin to Overview; save a line as a rule.
  *Files*, *Feedback*, *Vault* as before; *Intake* redirects to Profile.
- **Search** (⌘K) also finds clients by contact name or email, channel
  handle and rule text.
- **Invoices** (finance): "From services" adds the client's priced
  services as lines. Multi-currency (`lib/clients/money.ts`), numbered
  `PREFIX-YYYY-NNN` per year, lines, discount, tax, bank account per
  currency from Organization → General → Billing. Drafts are edited; sent,
  paid and void are read-only with reversible status moves. Send emails the
  client a link to the PDF (`/i/<token>`, 24 random bytes, no sign-in) and
  marks it sent. PDFs come from `lib/exports/clients/*` (React PDF).
- **Proposals** (the `documents` grant): proposals and agreements as blocks (heading,
  paragraph, list, pricing). Versions on every save. "Draft with AI" is one
  manual Workers AI call from the intake plus a brief; nothing is saved
  until the person saves. Send works like invoices (`/d/<token>`); a
  proposal can be turned into an agreement (a new draft linked by
  `from_document_id`). Agreements print signature boxes.

## Exports

- **Employee record PDF** (owners and admins, Export button on the employee
  profile): one person, a month, the last 7 or 30 days, or a custom range of
  up to six months. Sections: summary (always), attendance by month, report
  log with comments; options for missed days, fines and leave, and a review
  page with notes and signatures. The dialog shows live counts and an
  estimated page count (`getRecordPreview`).
- Figures and facts come from `lib/exports/employee-record/build.ts` (pure),
  data from `load.ts`, layout from `pdf.tsx` (React PDF, Geist from
  `node_modules/geist`). The route is `app/api/exports/employee-record`.
  Each export is logged as `record_exported` (hidden from managers).

## Notifications and activity

- **Notifications** (`notifications` table, `components/layout/notification-bell.tsx`):
  leave approved/rejected/requested, report commented, template / shift /
  supervisor assigned, invited/onboarded/deactivated/archived, attendance
  fine, birthday, leave balance adjusted. Destinations in
  `lib/notifications/link.ts`. Not built yet: deadline reminders.
- **Admin alerts, grouped** (`lib/notifications/grouped.ts`): owners and
  admins hear about every report comment and every name or birthday change
  someone makes in Settings. While unread, repeats update one row per report
  (or per person) with a count ("3 new comments on Ali's report") instead of
  adding rows. Comment alerts open the report in Track Reports
  (`/reports/all?report=<id>`).
- **Activity** (`activity_log`, `lib/helpers/activity-log.ts`): every server
  action logs an event. Admins see everything, managers see their
  departments' people (never org settings or other people's leave balances),
  members see events about themselves. Labels in
  `components/analytics/activity-feed.tsx`, icons and second lines in
  `activity-row.tsx`.
- **Testing mode** (`profiles.activity_muted`, owners only, Settings): while
  on, `logActivity()` drops that owner's own events (checked once a minute
  per person), so trying a feature leaves no trace in the feed. A "Testing
  mode" pill in the top bar links back to the switch. Notifications and
  emails still go out.

## Buddy (mascot)

- Every person is shown as a buddy (`components/mascot`, `lib/mascot`); no
  profile photos. Customised in the buddy dialog (wardrobe).
- Wearables unlock from report stats (`lib/mascot/catalog.ts`): streaks,
  on-time reports, total reports, perfect weeks, tenure, team 100% days,
  birthday, seasons. Checked from the browser once the hero shows
  (`syncMyUnlocks`).
- `lib/mascot` and `components/mascot` have a copy in
  `_handoff/dossier-buddy-kit` (ignored by git) that must stay identical.

## Known gaps (backlog)

Exports (monthly report log, attendance sheet), notification expansions,
announcements in the hero, accent colours tied to the buddy, mobile audit,
tasks system, file storage. See the project backlog for the full list.
