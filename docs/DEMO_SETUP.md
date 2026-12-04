# Dossier: demo data

`scripts/seed-showcase.ts` builds a complete demo organization, **Northwind Studio**, with made-up people and clients. It is what the README screenshots were taken from.

## Create it

You need an account in your Dossier (sign up first), and `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

```bash
npm run seed-showcase -- --owner you@example.com
```

Your account becomes the owner of Northwind Studio as a second organization; switch to it from the organization menu. Eleven demo accounts are created at `@northwind-demo.test` with random passwords nobody knows, so they can't sign in.

Without `--owner`, the script uses the single owner of the organization in `HIRING_ORGANIZATION_ID`.

## What it fills

- 12 people with departments, managers, supervisors, shifts, personal details and buddies with earned wearables
- A report template and three weeks of daily reports, with reactions and comments; today about half the team has reported
- Attendance, leave requests and balances
- Announcements, handbook pages and task boards
- Hiring: a careers site, two open roles and twelve applicants
- Clients: three clients with crew, contacts, brand kit, rules, services, plans, work, feedback, notes and a timeline, plus two invoices and a proposal

## Options

| Variable | Default | Use |
|---|---|---|
| `SHOWCASE_TZ` | this machine's time zone | The studio's time zone. Pick one where it is working hours now, and set the browser to the same zone, so times look natural. |
| `SHOWCASE_WEEK` | Mon to Fri, plus today | Working days as numbers, Sunday = 0. |

## Remove it

```bash
npm run seed-showcase:remove
```

Deletes the demo accounts, your Northwind profile and the organization. It refuses to run if a real account belongs only to Northwind Studio.
