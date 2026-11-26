-- Managers become a capability, not a role.
--
-- Until now "manager" meant two different things: profiles.role = 'manager'
-- (what every policy checked) and departments.manager_id (one person per
-- department, kept in step by a trigger). Managers saw the departments they
-- BELONGED to, which only matched the ones they managed because the trigger
-- forced it. From here on:
--
--   * department_managers (department_id, profile_id): any number of
--     managers per department. Being in it is what makes someone a manager.
--   * current_managed_department_ids(): the departments the signed-in person
--     manages. Every "as manager" policy keys off it; the role check goes.
--   * profiles.role is owner, admin or member. Every manager becomes a member
--     (nothing else about them changes; their departments move to the table).
--   * departments.manager_id, its sync trigger and its role check are gone.
--   * Handbook and notice audiences of kind role / value 'manager' match
--     people who manage a department.

-- PART 1: the table

create table if not exists public.department_managers (
  department_id uuid not null references public.departments (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (department_id, profile_id)
);

comment on table public.department_managers is
  'Who manages which department. Any number per department; a row here is what makes someone a manager.';

create index if not exists department_managers_profile_id_idx
  on public.department_managers (profile_id);

alter table public.department_managers enable row level security;

create policy department_managers_select
  on public.department_managers for select
  to authenticated
  using (
    department_id in (
      select d.id from public.departments d
      where d.organization_id = (
        select p.organization_id from public.profiles p where p.id = (select auth.uid())
      )
    )
  );

create policy department_managers_insert
  on public.department_managers for insert
  to authenticated
  with check ((select public.current_profile_role()) in ('owner', 'admin'));

create policy department_managers_delete
  on public.department_managers for delete
  to authenticated
  using ((select public.current_profile_role()) in ('owner', 'admin'));

-- PART 2: the helper every policy uses

create or replace function public.current_managed_department_ids()
returns uuid[]
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(array_agg(dm.department_id), '{}'::uuid[])
  from public.department_managers dm
  join public.profiles p on p.id = dm.profile_id
  where dm.profile_id = auth.uid()
    and p.is_active = true
    and p.archived_at is null;
$$;

comment on function public.current_managed_department_ids() is
  'The departments the signed-in person manages (empty when inactive or archived). Read bypassing RLS so policies can use it without recursion.';

revoke all on function public.current_managed_department_ids() from public;
grant execute on function public.current_managed_department_ids() to authenticated;

-- PART 3: move the data

insert into public.department_managers (department_id, profile_id)
select d.id, d.manager_id
from public.departments d
where d.manager_id is not null
on conflict do nothing;

-- The role trigger only lets owners and admins change a role; a migration
-- runs as the database owner with no auth.uid(), so it passes.
update public.profiles set role = 'member' where role = 'manager';

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'member'));

-- PART 4: departments.manager_id goes

drop trigger if exists departments_sync_manager_department on public.departments;
drop function if exists public.sync_manager_profile_department();
drop trigger if exists departments_manager_role_check on public.departments;
drop function if exists public.enforce_department_manager_role();
alter table public.departments drop column if exists manager_id;

-- PART 5: the "as manager" policies, same shape, keyed on managed departments

drop policy if exists profile_departments_select_as_manager on public.profile_departments;
create policy profile_departments_select_as_manager
  on public.profile_departments for select
  using (department_id = any(public.current_managed_department_ids()));

drop policy if exists profiles_select_department_as_manager on public.profiles;
create policy profiles_select_department_as_manager
  on public.profiles for select
  using (
    id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists daily_reports_select_department_as_manager on public.daily_reports;
create policy daily_reports_select_department_as_manager
  on public.daily_reports for select
  using (
    author_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists attendance_records_select_as_manager on public.attendance_records;
create policy attendance_records_select_as_manager
  on public.attendance_records for select
  to authenticated
  using (
    profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists leave_requests_select_as_manager on public.leave_requests;
create policy leave_requests_select_as_manager
  on public.leave_requests for select
  to authenticated
  using (
    profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists leave_balances_manager_select on public.leave_balances;
create policy leave_balances_manager_select
  on public.leave_balances for select
  using (
    profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists leave_accruals_manager_select on public.leave_accruals;
create policy leave_accruals_manager_select
  on public.leave_accruals for select
  using (
    profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists shift_assignments_manager_select on public.shift_assignments;
create policy shift_assignments_manager_select
  on public.shift_assignments for select
  using (
    profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

drop policy if exists "activity_log_manager_select" on public.activity_log;
create policy "activity_log_manager_select"
  on public.activity_log for select
  to authenticated
  using (
    org_id = (
      select p.organization_id from public.profiles p
      where p.id = (select auth.uid())
    )
    and event_type not in (
      'org_settings_changed',
      'accrual_run',
      'department_created',
      'department_edited',
      'department_archived',
      'template_created',
      'template_edited',
      'template_archived',
      'record_exported'
    )
    and (event_type <> 'leave_balance_adjusted' or target_id = (select auth.uid()))
    and target_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_managed_department_ids())
    )
  );

-- PART 6: audiences — "Managers" means people who manage a department

create or replace function public.audience_rule_matches(
  rule_kind text,
  rule_value text,
  person_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case rule_kind
      when 'everyone' then true
      when 'profile' then rule_value = me.id::text
      when 'role' then (
        rule_value = me.role
        or (rule_value = 'manager' and exists (
          select 1 from public.department_managers dm
          where dm.profile_id = me.id
        ))
        or (rule_value = 'supervisor' and exists (
          select 1 from public.member_supervisors ms
          where ms.supervisor_id = me.id
        ))
      )
      when 'department' then exists (
        select 1 from public.profile_departments pd
        where pd.profile_id = me.id
          and pd.department_id::text = rule_value
      )
      when 'designation' then
        btrim(coalesce(me.designation, '')) <> ''
        and lower(btrim(rule_value)) = lower(btrim(me.designation))
      when 'employment_type' then rule_value = me.employment_type
      when 'work_location' then
        rule_value = case when me.is_remote then 'remote' else 'on_site' end
      else false
    end
    from public.profiles me
    where me.id = person_id
  ), false);
$$;

-- PART 7: who is in a member's directory (owners, admins, their managers, their supervisors)

create or replace function public.my_directory_profile_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct x.id), '{}')
  from (
    select p.id
    from public.profiles p
    where p.organization_id = (
      select me.organization_id from public.profiles me
      where me.id = (select auth.uid())
    )
      and p.role in ('owner', 'admin')
    union
    select dm.profile_id
    from public.department_managers dm
    join public.profile_departments pd on pd.department_id = dm.department_id
    where pd.profile_id = (select auth.uid())
    union
    select ms.supervisor_id
    from public.member_supervisors ms
    where ms.member_id = (select auth.uid())
  ) x
  where x.id is not null;
$$;

-- PART 8: tasks a manager can read

create or replace function public.can_read_task(task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select
      me.role in ('owner', 'admin')
      or t.created_by = me.id
      or t.owner_id = me.id
      or exists (select 1 from public.task_helpers h where h.task_id = t.id and h.profile_id = me.id)
      or exists (select 1 from public.task_steps s where s.task_id = t.id and s.owner_id = me.id)
      -- Everyone in the task's department sees its board.
      or (t.department_id is not null and exists (
        select 1 from public.profile_departments pd
        where pd.profile_id = me.id and pd.department_id = t.department_id
      ))
      or (t.department_id is not null and exists (
        select 1 from public.department_managers dm
        where dm.department_id = t.department_id and dm.profile_id = me.id
      ))
      -- The owner's managers and supervisors.
      or (t.owner_id is not null and exists (
        select 1
        from public.profile_departments pd
        join public.department_managers dm on dm.department_id = pd.department_id
        where pd.profile_id = t.owner_id and dm.profile_id = me.id
      ))
      or (t.owner_id is not null and exists (
        select 1 from public.member_supervisors ms
        where ms.member_id = t.owner_id and ms.supervisor_id = me.id
      ))
      -- Open tasks: the people they are open to.
      or (t.owner_id is null and exists (
        select 1 from public.task_audiences a
        where a.task_id = t.id
          and (
            (a.kind = 'department' and exists (
              select 1 from public.profile_departments pd
              where pd.profile_id = me.id and pd.department_id::text = a.value
            ))
            or (a.kind = 'designation' and lower(btrim(a.value)) = lower(btrim(me.designation)))
          )
      ))
    from public.profiles me
    join public.tasks t
      on t.id = can_read_task.task_id
     and t.organization_id = me.organization_id
    where me.id = (select auth.uid())
  ), false);
$$;

-- PART 9: personal notices a manager can read

create or replace function public.can_read_notice(notice_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select
      case
        when me.role in ('owner', 'admin') then true
        when n.created_by = me.id then true
        when n.published_at is null or n.archived_at is not null then false
        when n.kind = 'personal' then (
          n.target_profile_id = me.id
          or exists (
            select 1
            from public.profile_departments pd
            join public.department_managers dm on dm.department_id = pd.department_id
            where pd.profile_id = n.target_profile_id
              and dm.profile_id = me.id
          )
          or exists (
            select 1 from public.member_supervisors ms
            where ms.member_id = n.target_profile_id
              and ms.supervisor_id = me.id
          )
        )
        else public.audience_matches(
          (
            select jsonb_agg(jsonb_build_object('kind', a.kind, 'value', a.value))
            from public.notice_audiences a
            where a.notice_id = n.id
          ),
          me.id
        )
      end
    from public.profiles me
    join public.notices n
      on n.id = can_read_notice.notice_id
     and n.organization_id = me.organization_id
    where me.id = (select auth.uid())
  ), false);
$$;
