# Dossier

> The operating system for a services team: people, work, hiring and clients in one place.

![Dossier Banner](./docs/banner.jpg)

Dossier brings a team's daily operations into one connected workspace: people and daily reports, attendance and leave, task boards, a handbook, files, hiring with a public careers site, and client work with invoices and proposals. Everything talks to everything else: a client's work board is made of the same tasks your team sees on its own boards, applicants flow from the careers site into hiring, and every page is shaped by the viewer's role.

Used every day by a team of 15+ at Inoma Digital.

### Highlights

- **One task system everywhere.** A client's monthly work board is made of the same tasks as the team boards; move a card on either and both update.
- **Data isolated per organization in the database.** Row-level security scopes every row to its organization and the viewer's role, so a bug in a page can't leak another team's data.
- **Careers site with no database keys.** The public site is a separate app that talks to Dossier only through signed requests.
- **Fast by design.** Pages fetch in parallel and are measured by network round trips, not rows ([docs/PERFORMANCE.md](./docs/PERFORMANCE.md)).
- **Built for real use.** Two-step sign-in, nightly file backups, a daily email cap, a system log, and checks on every push.

---

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/home.jpg" alt="Home: the buddy, today's report and the team's progress" /><br /><sub>Home: the buddy, today's report and the team's progress</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/people.jpg" alt="People" /><br /><sub>People</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/reports.jpg" alt="Daily reports" /><br /><sub>Daily reports</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/attendance.jpg" alt="Attendance" /><br /><sub>Attendance</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/tasks.jpg" alt="Task boards, client work included" /><br /><sub>Task boards, client work included</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/client-overview.jpg" alt="A client: timeline, briefing and the month's work" /><br /><sub>A client: timeline, briefing and the month's work</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/hiring-board.jpg" alt="Hiring board" /><br /><sub>Hiring board</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/careers-site.jpg" alt="Careers site editor with live preview" /><br /><sub>Careers site editor with live preview</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/invoice.jpg" alt="Invoice with PDF preview" /><br /><sub>Invoice with PDF preview</sub></td>
    <td width="50%"><img src="./docs/assets/screenshots/buddy-wardrobe.jpg" alt="Buddy wardrobe" /><br /><sub>Buddy wardrobe</sub></td>
  </tr>
</table>

<sub>Screenshots from a demo organization with made-up people and clients.</sub>

---

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| UI | Tailwind v4, shadcn/ui, own design system and lint rules |
| Database and auth | Supabase (PostgreSQL, Auth, row-level security), authenticator-app two-step sign-in |
| Files | Cloudflare R2 with signed URLs, in-page viewers, nightly safety copy |
| Email | Resend, one email catalog with a daily cap and a log |
| AI | Cloudflare Workers AI for applicant review; own CV reader service |
| Hosting | Vercel (functions in Singapore, next to the database); careers site as a second Vercel project |
| Checks | GitHub Actions on every push: types, lint and rule checks |

---

## Features

### People and organization
- Profiles, guided onboarding, private personal details, employee record export (PDF)
- Departments with any number of managers, supervisors ("reports to"), org chart, birthdays
- Invitations by email with 7-day links that survive link previews
- Handbook with policies and SOPs, must-acknowledge notices
- Multi-organization: one account can belong to several organizations and switch between them; data is isolated per organization in the database

### Daily work
- Daily reports from templates (individual, department or organization default), with comments, reactions and file attachments
- Announcements with audiences and acknowledgements
- Home dashboards per role, activity feed, notifications, command palette (Cmd+K)

### Tasks
- Built-in task boards, Trello-style: drag cards across columns, one board per department
- A full task composer: several assignees, due dates, priority, details and files
- Connected to clients: every card on a client's monthly work board is a task, so moving it on either board moves both, and client tasks only reach people who can see that client
- Each person sees their own work in one place, with the client and stage on every card
- Notifications, activity and search (Cmd+K) cover tasks like everything else

### Attendance and leave
- Monthly grid, company holidays, leave requests and balances
- Per-person contract years with monthly accrual and year-end encashment
- Managers have read-only access to their people's attendance

### Hiring (formerly HireScout)
- Roles, shared question sections, imports, applicant tables and boards, stars, side-by-side compare
- Public careers site whose words, colours and logo are all managed from Dossier; it holds no database keys and talks to Dossier through signed requests
- AI review of one applicant at a time against a role brief, using the CV read into text

### Clients (formerly AgencyOS)
- Client workspace: crew, a monthly work board built on Tasks, a guide with the brand kit and rules, a timeline, and files
- Invoices with live PDF preview and proposals/agreements
- A vault for client credentials, behind two-step sign-in
- Owners-only until switched on per organization

### Buddy
- Every person is a buddy instead of a profile photo, drawn live on the home page
- A wardrobe of 25 wearables across rarities (starter, common, rare, epic, legendary, seasonal, special)
- Wearables unlock from real work: report streaks, on-time reports, total reports, perfect weeks, tenure, team 100% days, birthdays and seasons

### Speed and safety
- Pages load data in parallel with cached queries, counting network round trips rather than rows ([docs/PERFORMANCE.md](./docs/PERFORMANCE.md))
- Row-level security in the database, deactivated accounts lose access at once, security headers, system log for emails, errors and sign-in links
- Phone layouts for most pages, light and dark mode

---

## Roles

| Role | Access |
|---|---|
| **Owner** | Everything, including organization settings |
| **Admin** | Everything except organization settings |
| **Manager** | Their departments: reports, people, read-only attendance |
| **Member** | Own reports, tasks, attendance and profile |

Managers are a capability: any number per department, alongside a person's role.

---

## Project structure

```
app/                        # Next.js App Router: pages and layouts
careers/                    # Public careers site (separate Next.js app)
components/                 # Shared and feature UI components
lib/                        # Server actions, Supabase clients, helpers, buddy catalog
supabase/migrations/        # SQL migrations (applied manually)
types/                      # TypeScript types
scripts/                    # Checks, ops and seeding utilities
docs/                       # Architecture, features, performance, design and guides
```

---

## Development

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and fill in the Supabase URL, anon key and service-role key. The comments in `.env.example` say which keys each optional feature (email, files, AI, careers site) needs; email, for one, is skipped and logged when its keys are missing.
3. Run the SQL files in `supabase/migrations/` in filename order in the Supabase SQL Editor.
4. Install and start:

   ```bash
   npm install
   npm run dev
   ```

5. Sign up at `http://localhost:3000` and create your organization.
6. Optional sample data: `npm run seed-showcase -- --owner you@example.com` adds a demo organization, Northwind Studio, with made-up people, reports, attendance, tasks, hiring and clients, and makes your account its owner. `npm run seed-showcase:remove` deletes it again. See [docs/DEMO_SETUP.md](./docs/DEMO_SETUP.md).

Before pushing, run `npm run check` (types, lint and rule checks). CI runs the same checks.

---

## Documentation

| Doc | Purpose |
|---|---|
| [`docs/FEATURES.md`](./docs/FEATURES.md) | What is built, where it lives, who sees it |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | System architecture and data flow |
| [`docs/ORGANIZATIONS.md`](./docs/ORGANIZATIONS.md) | Multi-organization model and isolation rules |
| [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md) | How pages load data fast |
| [`docs/PERMISSIONS.md`](./docs/PERMISSIONS.md) | Role permission matrix |
| [`docs/STORAGE.md`](./docs/STORAGE.md) | Files on R2 |
| [`docs/EMAIL.md`](./docs/EMAIL.md) | Email catalog and sending |
| [`docs/TWO-STEP-SIGN-IN.md`](./docs/TWO-STEP-SIGN-IN.md) | Authenticator-app sign-in |
| [`docs/CAREERS.md`](./docs/CAREERS.md) | Careers site |
| [`docs/UI_GUIDELINES.md`](./docs/UI_GUIDELINES.md) | Design system and component conventions |

---

## License

MIT
