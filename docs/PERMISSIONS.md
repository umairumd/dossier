# Dossier — Permissions & Roles

## Role Overview

Dossier has three roles, stored in `profiles.role`:

| Role | Purpose | Count per Org |
|------|---------|---------------|
| **Owner** | Full organization control, including settings | At least one (protected) |
| **Admin** | People and department operations | Many |
| **Member** | Everyone else; what they can do beyond their own work is granted, not a role | Many |

"Manager" is **not a role** (since Nov 2026). A manager is a member with a
row in `department_managers (department_id, profile_id)`; a department can
have any number, and a person can manage several. Supervising is the same
idea (`member_supervisors`). The helpers in `lib/helpers/access.ts`
(`managesTeam`, `hasTeam`, `isLeader`) and the SQL function
`current_managed_department_ids()` are the only places that decide it.

---

## Role Capabilities Matrix

### Data Access

| Resource | Member | Manager | Admin |
|----------|----------|---------|-------|
| Own profile | Read, Update (name only) | Read, Update (name only) | Read, Update (name only) |
| Department profiles | — | Read (own dept) | Read (all) |
| All profiles | — | — | Read, Update, Delete |
| Departments | Read (list) | Read (list) | Full CRUD |
| Own reports | Read, Create | Read, Create | Read, Create |
| Department reports | — | Read (own dept) | Read (all) |
| All reports | — | — | Read (all) |
| Organization settings | Read | Read | Read, Update |

### Actions

| Action | Member | Manager | Admin |
|--------|----------|---------|-------|
| Submit daily report | Yes | Yes (RLS) | Yes (RLS) |
| View report history | Own only | Own + dept | All |
| Change own password | Yes | Yes | Yes |
| Change own name | Yes | Yes | Yes |
| Invite employees | — | — | Yes |
| Edit employee details | — | — | Yes |
| Change employee role | — | — | Yes |
| Deactivate/Reactivate | — | — | Yes |
| Archive/Restore | — | — | Yes |
| Permanently delete | — | — | Yes (archived only) |
| Create departments | — | — | Yes |
| Edit departments | — | — | Yes |
| Assign managers | — | — | Yes |
| Archive departments | — | — | Yes |
| Change report deadline | — | — | Yes |
| View org analytics | — | — | Yes |
| View invitation list | — | — | Yes |
| Resend invitations | — | — | Yes |

---

## Member Role

### What Members Can Do

**Reports:**
- Submit one daily report per day
- View their own report history
- See their current streak and completion percentage

**Profile:**
- View their own profile details
- Change their display name
- Change their password

**Navigation:**
- Home (Member Dashboard)
- Reports → Daily Report
- Reports → Report History
- Settings → Profile
- Settings → Account

### What Members Cannot Do

- View other employees' reports
- View the team roster
- Change their role or department
- Access admin or manager routes

### RLS Enforcement

```sql
-- Members can only read their own profile
create policy profiles_select_own on profiles for select
  using (id = auth.uid());

-- Members can only read their own reports
create policy daily_reports_select_own on daily_reports for select
  using (author_id = auth.uid());

-- Members can only insert reports for themselves
create policy daily_reports_insert_own on daily_reports for insert
  with check (author_id = auth.uid());
```

---

## Manager Role

### What Managers Can Do

**Team Oversight:**
- View team dashboard (today's completion, missing, trends)
- Browse team reports by date
- See who's missing reports and when they last submitted
- View team member profiles (read-only)
- View individual employee's recent reports

**Reports:**
- Submit their own daily report (via RLS, no nav link)
- View their own report history

**Profile:**
- Change their display name
- Change their password

**Navigation:**
- Home (Manager Dashboard)
- Reports → Team Reports
- Reports → Missing Reports
- People → Team Members
- Settings → Profile
- Settings → Account

### What Managers Cannot Do

- Invite or edit employees
- Change roles or departments
- Deactivate or archive anyone
- Access other departments' data
- Change organization settings

### RLS Enforcement

Every "as manager" policy has the same shape: the row belongs to someone in
a department the signed-in person manages. No role check.

```sql
create policy daily_reports_select_department_as_manager on daily_reports for select
  using (
    author_id in (
      select pd.profile_id from profile_departments pd
      where pd.department_id = any(current_managed_department_ids())
    )
  );
```

The same pattern covers profiles, profile_departments, attendance_records,
leave_requests, leave_balances, leave_accruals, shift_assignments and
activity_log (migration `20261128000014`). Tasks, notices and the member
directory read `department_managers` directly in their functions.

### Manager Visibility Logic

A manager sees people who are in a department they manage (`department_managers`
→ `profile_departments`), active and not archived. Making someone a manager of
a department also makes them a member of it, so their team is always one they
belong to.

---

## Admin Role

### What Admins Can Do

**Full Organization Management:**
- View organization overview dashboard
- Invite new employees with any role
- Edit any employee's details (name, email, role, department)
- Deactivate and reactivate accounts
- Archive and restore accounts
- Permanently delete archived accounts
- Create, edit, archive, and delete departments
- Assign managers to departments
- View all reports from all employees
- View organization-wide analytics
- Change organization settings (report deadline)
- View and manage invitations

**Reports:**
- Submit their own daily report (via RLS, no nav link)
- View their own report history

**Profile:**
- Change their display name
- Change their password

**Navigation:**
- Home (Admin Dashboard)
- Reports → Analytics
- People → Employees
- People → Departments
- Organization → Invitations
- Organization → Activity
- Organization → Settings
- Settings → Profile
- Settings → Account

### What Admins Cannot Do

- Demote themselves from admin
- Deactivate their own account
- Archive their own account
- Delete their own account
- Delete the last admin account
- Deactivate/archive the last active admin

### RLS Enforcement

```sql
-- Admins can read all profiles
create policy profiles_select_all_as_admin on profiles for select
  using (current_profile_role() = 'admin');

-- Admins can update all profiles
create policy profiles_update_all_as_admin on profiles for update
  using (current_profile_role() = 'admin')
  with check (current_profile_role() = 'admin');

-- Admins can read all reports
create policy daily_reports_select_all_as_admin on daily_reports for select
  using (current_profile_role() = 'admin');

-- Department operations require admin
create policy departments_write_as_admin on departments for insert
  with check (current_profile_role() = 'admin');
```

### Service Role Operations

Admin operations that modify auth.users (invite, email change, ban, delete) use the service-role client, which bypasses RLS. These operations are protected by `requireAdminUser()`:

```typescript
export async function requireAdminUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  if (!user) throw new Error("Not authenticated.");
  
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
    
  if (profile?.role !== "admin") throw new Error("Not authorized.");
  
  return user;
}
```

---

## Account Safety Rules

### Last Admin Protection

The organization must always have at least one active, non-archived admin. The following operations check `countActiveAdmins()`:

| Operation | Check |
|-----------|-------|
| Change admin's role to non-admin | Must have ≥2 active admins |
| Deactivate an admin | Must have ≥2 active admins |
| Archive an admin | Must have ≥2 active admins |
| Permanently delete an admin | Must have ≥2 total admins (including archived) |

### Self-Protection

Admins cannot perform destructive actions on themselves:

- Cannot demote themselves (role change blocked)
- Cannot deactivate themselves (action blocked)
- Cannot archive themselves (action blocked)
- Cannot delete themselves (action blocked)

---

## Organizations

Every policy is scoped to the active organization (see `docs/ORGANIZATIONS.md`):
a role applies inside one organization, and an account that belongs to
several has a separate profile, with its own role, in each.

## Clients: crew and grants (not roles)

Owners and admins have everything on every client. Everyone else gets in
through a client's **crew** (`client_managers`, managed from the client's
header → Crew, `saveClientCrew`) or a person-level grant:

| Per client (crew seat) | Opens |
|---|---|
| on the crew (Lead or Member) | the client: overview and briefing, work (services, plans, deliverables; no prices), brand kit, profile (rules, contacts, channels, sections except Pricing/Internal), activity, files, feedback, proposals |
| `vault` switch | the client's logins, Pricing and Internal notes; the Vault page in the sidebar |
| `invoices` switch | the client's invoices and money; Invoices in the sidebar |

| Per person (Assignments card → Clients) | Opens |
|---|---|
| `client_access` = `all` | every client without being on its crew (`none`/`assigned` both mean "their crews") |
| `finance` | invoices of every client they see, and Billing settings (e.g. an accountant) |

Leads are the client's main people (shown first, any number); being Lead
grants nothing extra. `documents` is kept on profiles but no longer gates
anything: proposals follow the client. RLS: `can_see_client(uuid)` (crew
counts), `can_bill_client(uuid)`, and the `client_vault` policy (vault
switch); the server re-checks through `clientContext()` / `gateClient()`
(`canBill`, `canOpenVault`) before using the service role.

Each crew seat also has a **discipline** (Design, Social, Development, Ads,
Content, Account/PM). It grants nothing: it picks the person's briefing,
the rules they are notified about and who plans default to.

The client's own knowledge and work (`client_events`, `client_notes`,
`client_rules`, `client_contacts`, `client_channels`, `client_brand`,
`client_services`, `client_deliverable_plans`) is read and written by
anyone who can see the client: shared knowledge is the point. Exceptions:

- **Prices** live in `client_service_prices`, readable only through
  `can_bill_client` and shown only to people who bill the client.
- **Money events** (invoice sent/paid/void) are left out of the timeline
  for people without invoices on the client.
- **Vault events** (`sensitive`) only for people who may open the vault
  (`can_open_client_vault`), which now also guards the Pricing and Internal
  sections in RLS.
- Removing a service: leaders and "all clients" people only.
- Editing or deleting an update: its author, or an owner/admin.
- Deliverables are tasks with `client_id`: `can_read_task` lets everyone
  who sees the client read them; they work on them (stage, comments) and
  the crew's leads, leaders and "all clients" people edit them.

## Future Role Expansion

### Possible Future Roles

| Role | Use Case |
|------|----------|
| **Super Admin** | Multi-org management, billing |
| **HR Manager** | Leave approvals, documents, no report access |
| **Department Lead** | Manager + limited admin for their department |
| **Viewer** | Read-only access to reports (founder/executive) |

### Adding a New Role

1. Add to `profiles_role_check` constraint
2. Create RLS policies for the new role
3. Add to `UserRole` TypeScript type
4. Add navigation items with `roles: ["newrole"]`
5. Create any new layouts or route guards
6. Document in this file

### Dual-Role Considerations

Currently, each profile has exactly one role. If a manager needs to submit reports:
- RLS allows it (they can insert their own reports)
- But the nav doesn't show Daily Report for managers

Options for the future:
1. Add Daily Report to manager nav
2. Create a separate "reporting manager" role
3. Support multiple roles per profile

---

## Permission Troubleshooting

### "Not authorized" on Admin Action

1. Check `profiles.role = 'admin'` for the user
2. Verify `requireAdminUser()` is called before `createAdminClient()`
3. Check the user's session is valid (`getUser()` returns a user)

### Manager Can't See Team

1. Check manager's `profiles.department_id` matches the department
2. Verify `departments.manager_id` points to the manager
3. The sync trigger should handle this, but check both values

### Member Can't Submit Report

1. Check `profiles.is_active = true`
2. Check `profiles.archived_at IS NULL`
3. Verify they haven't already submitted for today

### Report Not Visible to Manager

1. Check the author's `department_id` matches the manager's
2. Verify the report's `report_date` matches the filter
3. Check RLS policies are enabled on `daily_reports`
