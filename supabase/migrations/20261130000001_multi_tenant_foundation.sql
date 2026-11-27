-- Multi-tenant foundation (Nov 2026).
--
-- Dossier becomes a product any organization can use: every organization
-- is fully isolated, and one account (email) can belong to several
-- organizations with one profile in each.
--
-- 1. profiles.user_id: the account behind a profile. Until now a profile's
--    id WAS the account id; that stays true for every existing row and for
--    the first organization an account joins (handle_new_user), and a
--    profile in a second organization gets its own id.
-- 2. The active organization is the "active_org" claim in the session's
--    app_metadata (set by the app when the person switches), checked
--    against the account's memberships; without a claim, the first one.
--    current_profile_id() and current_organization_id() are the two facts
--    every policy and helper is built on from here.
-- 3. organization_settings is one row per organization instead of a
--    singleton.
-- 4. Every policy is rewritten: profile identity through
--    current_profile_id(), and an organization predicate on every table.
--    Role-based policies ("an owner sees all reports") now mean "an owner
--    sees all reports OF THEIR ORGANIZATION".

-- PART 1: the account behind a profile ----------------------------------

alter table public.profiles
  add column if not exists user_id uuid references auth.users (id) on delete cascade;
update public.profiles set user_id = id where user_id is null;
alter table public.profiles alter column user_id set not null;
create index if not exists profiles_user_id_idx on public.profiles (user_id);
-- One profile per account per organization (a profile with no organization
-- yet, straight after sign-up, is allowed once per account).
create unique index if not exists profiles_user_org_unique
  on public.profiles (user_id, organization_id) where organization_id is not null;
create unique index if not exists profiles_user_no_org_unique
  on public.profiles (user_id) where organization_id is null;

alter table public.organizations
  add column if not exists created_by uuid references auth.users (id) on delete set null;

-- PART 2: identity ------------------------------------------------------

create or replace function public.my_organization_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select p.organization_id
  from public.profiles p
  where p.user_id = auth.uid()
    and p.organization_id is not null
    and p.is_active = true
    and p.archived_at is null;
$$;
revoke all on function public.my_organization_ids() from public;
grant execute on function public.my_organization_ids() to authenticated;

-- The organization this session acts in: the active_org claim when it names
-- one of the account's organizations, else the one joined first.
create or replace function public.current_organization_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select p.organization_id
  from public.profiles p
  where p.user_id = auth.uid()
    and p.organization_id is not null
    and p.archived_at is null
  order by
    (p.organization_id::text = nullif(auth.jwt() -> 'app_metadata' ->> 'active_org', '')) desc,
    p.created_at asc
  limit 1;
$$;
revoke all on function public.current_organization_id() from public;
grant execute on function public.current_organization_id() to authenticated;

-- The requesting account's profile in the active organization.
create or replace function public.current_profile_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select p.id
  from public.profiles p
  where p.user_id = auth.uid()
    and p.organization_id is not distinct from public.current_organization_id()
  limit 1;
$$;
revoke all on function public.current_profile_id() from public;
grant execute on function public.current_profile_id() to authenticated;

-- Is this profile in the active organization? The predicate for tables that
-- carry a profile id but no organization id.
create or replace function public.in_my_org(profile uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = in_my_org.profile
      and p.organization_id = public.current_organization_id()
  );
$$;
revoke all on function public.in_my_org(uuid) from public;
grant execute on function public.in_my_org(uuid) to authenticated;

create or replace function public.current_profile_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = public.current_profile_id()
    and p.is_active = true
    and p.archived_at is null
    and (
      coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1
        from auth.mfa_factors f
        where f.user_id = auth.uid()
          and f.status = 'verified'
      )
    );
$$;

create or replace function public.current_profile_department_ids()
returns uuid[]
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(array_agg(department_id), '{}'::uuid[])
  from public.profile_departments
  where profile_id = public.current_profile_id();
$$;

-- profiles.department_id is long gone (profile_departments replaced it);
-- the helper that read it goes with it.
drop function if exists public.current_profile_department_id() cascade;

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
  where dm.profile_id = public.current_profile_id()
    and p.is_active = true
    and p.archived_at is null;
$$;

create or replace function public.my_directory_profile_ids()
returns uuid[]
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(array_agg(distinct x.id), '{}')
  from (
    select p.id
    from public.profiles p
    where p.organization_id = public.current_organization_id()
      and p.role in ('owner', 'admin')
    union
    select dm.profile_id
    from public.department_managers dm
    join public.profile_departments pd on pd.department_id = dm.department_id
    where pd.profile_id = public.current_profile_id()
    union
    select ms.supervisor_id
    from public.member_supervisors ms
    where ms.member_id = public.current_profile_id()
  ) x
  where x.id is not null;
$$;

create or replace function public.current_profile_finance()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((
    select me.role in ('owner', 'admin') or me.finance
    from public.profiles me
    where me.id = public.current_profile_id() and me.is_active and me.archived_at is null
  ), false);
$$;

create or replace function public.can_see_client(client uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((
    select
      me.role in ('owner', 'admin')
      or me.client_access = 'all'
      or (me.client_access = 'assigned' and exists (
        select 1 from public.client_managers cm
        where cm.client_id = c.id and cm.profile_id = me.id
      ))
    from public.profiles me
    join public.clients c on c.id = can_see_client.client and c.organization_id = me.organization_id
    where me.id = public.current_profile_id()
      and me.is_active
      and me.archived_at is null
  ), false);
$$;

create or replace function public.search_my_reports(search_query text)
returns setof public.daily_reports
language sql
security definer
stable
set search_path = public
as $$
  select * from public.daily_reports
  where author_id = public.current_profile_id()
  and (
    content ilike '%' || search_query || '%'
    or blockers ilike '%' || search_query || '%'
    or additional_notes ilike '%' || search_query || '%'
    or field_responses::text ilike '%' || search_query || '%'
  )
  order by report_date desc, submitted_at desc
  limit 50;
$$;

-- A new account's first profile carries its account id (as before) and
-- user_id. The organization comes from the invitation or the sign-up flow.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, user_id, full_name, role, contract_start)
  values (
    new.id,
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email, 'New user'),
    'member',
    date_trunc('month', now())::date
  )
  on conflict (id) do nothing;
  return new;
end;
$$;


-- Readers of tasks, notices and handbook docs: the same rules, keyed on the
-- active profile.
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
    where me.id = public.current_profile_id()
  ), false);
$$;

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
    where me.id = public.current_profile_id()
  ), false);
$$;

create or replace function public.can_read_handbook_doc(doc_id uuid)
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
        when d.version = 0 or d.archived_at is not null then false
        when exists (
          select 1 from public.handbook_doc_audiences a where a.doc_id = d.id
        ) then public.audience_matches(
          (
            select jsonb_agg(jsonb_build_object('kind', a.kind, 'value', a.value))
            from public.handbook_doc_audiences a
            where a.doc_id = d.id
          ),
          me.id
        )
        else (
          -- A job description with no audience: people with that designation.
          d.kind = 'jd'
          and btrim(d.jd_designation) <> ''
          and lower(btrim(d.jd_designation)) = lower(btrim(me.designation))
        )
      end
    from public.profiles me
    join public.handbook_docs d
      on d.id = can_read_handbook_doc.doc_id
     and d.organization_id = me.organization_id
    where me.id = public.current_profile_id()
  ), false);
$$;

-- PART 3: settings per organization ---------------------------------------

alter table public.organization_settings
  add column if not exists organization_id uuid references public.organizations (id) on delete cascade;
update public.organization_settings s
  set organization_id = (select o.id from public.organizations o order by o.created_at limit 1)
  where s.organization_id is null;
alter table public.organization_settings alter column organization_id set not null;
-- The row used to be found by its boolean id (always true). From here the
-- organization is the key; the boolean column stays as a harmless default.
alter table public.organization_settings drop constraint if exists organization_settings_pkey;
alter table public.organization_settings drop constraint if exists organization_settings_singleton;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organization_settings'::regclass and contype = 'p'
  ) then
    alter table public.organization_settings add primary key (organization_id);
  end if;
end $$;
comment on column public.organization_settings.id is 'Legacy singleton flag; the key is organization_id.';

-- Reports are dated in the author's organization's time zone.
create or replace function public.enforce_daily_report_today_only()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tz text;
  today date;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  select s.timezone into tz
  from public.organization_settings s
  join public.profiles p on p.organization_id = s.organization_id
  where p.id = new.author_id
  limit 1;
  today := (now() at time zone coalesce(nullif(btrim(tz), ''), 'UTC'))::date;

  if tg_op = 'INSERT' then
    new.report_date := today;
    new.submitted_at := now();
    new.created_at := now();
    return new;
  end if;

  if old.report_date <> today then
    raise exception 'You can only edit today''s report.'
      using errcode = '42501';
  end if;

  new.id := old.id;
  new.author_id := old.author_id;
  new.report_date := old.report_date;
  new.submitted_at := old.submitted_at;
  new.created_at := old.created_at;
  new.template_id := old.template_id;
  return new;
end;
$$;

-- Errors are kept per organization where the page knew it.
alter table public.system_events
  add column if not exists organization_id uuid references public.organizations (id) on delete cascade;
update public.system_events
  set organization_id = (select o.id from public.organizations o order by o.created_at limit 1)
  where organization_id is null;
create index if not exists system_events_org_idx on public.system_events (organization_id, last_seen_at desc);
update public.email_log
  set organization_id = (select o.id from public.organizations o order by o.created_at limit 1)
  where organization_id is null;

-- PART 4: every policy, with the organization in it ------------------------

drop policy if exists activity_log_admin_select on public.activity_log;
create policy activity_log_admin_select on public.activity_log for select using (((select public.current_profile_role()) in ('owner', 'admin')) and org_id = (select public.current_organization_id()));

drop policy if exists activity_log_manager_select on public.activity_log;
create policy activity_log_manager_select on public.activity_log for select using ( org_id = (select public.current_organization_id()) and array_length(public.current_managed_department_ids(), 1) > 0 and ( target_id is null or target_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) ) );

drop policy if exists activity_log_owner_delete on public.activity_log;
create policy activity_log_owner_delete on public.activity_log for delete using (((select public.current_profile_role()) = 'owner') and org_id = (select public.current_organization_id()));

drop policy if exists attendance_records_admin_all on public.attendance_records;
create policy attendance_records_admin_all on public.attendance_records for all using ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id())) with check ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id()));

drop policy if exists attendance_records_select_as_manager on public.attendance_records;
create policy attendance_records_select_as_manager on public.attendance_records for select to authenticated using ( profile_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists attendance_records_select_as_supervisor on public.attendance_records;
create policy attendance_records_select_as_supervisor on public.attendance_records for select using ( exists ( select 1 from public.member_supervisors ms where ms.supervisor_id = (select public.current_profile_id()) and ms.member_id = attendance_records.profile_id ) );

drop policy if exists attendance_records_self_select on public.attendance_records;
create policy attendance_records_self_select on public.attendance_records for select using (profile_id = (select public.current_profile_id()));

drop policy if exists client_document_versions_select on public.client_document_versions;
create policy client_document_versions_select on public.client_document_versions for select to authenticated using (exists (select 1 from public.client_documents d where d.id = client_document_versions.document_id and public.can_see_client(d.client_id)));

drop policy if exists client_documents_select on public.client_documents;
create policy client_documents_select on public.client_documents for select to authenticated using (public.can_see_client(client_id));

drop policy if exists client_feedback_select on public.client_feedback;
create policy client_feedback_select on public.client_feedback for select to authenticated using (public.can_see_client(client_id));

drop policy if exists client_feedback_templates_select on public.client_feedback_templates;
create policy client_feedback_templates_select on public.client_feedback_templates for select to authenticated using (organization_id = (select public.current_organization_id()));

drop policy if exists client_managers_select on public.client_managers;
create policy client_managers_select on public.client_managers for select to authenticated using (public.can_see_client(client_id));

drop policy if exists client_section_versions_select on public.client_section_versions;
create policy client_section_versions_select on public.client_section_versions for select to authenticated using (public.can_see_client(client_id));

drop policy if exists client_sections_select on public.client_sections;
create policy client_sections_select on public.client_sections for select to authenticated using (public.can_see_client(client_id));

drop policy if exists client_vault_select on public.client_vault;
create policy client_vault_select on public.client_vault for select to authenticated using ( exists ( select 1 from public.profiles me where me.id = (select public.current_profile_id()) and me.is_active and me.archived_at is null and me.organization_id = client_vault.organization_id and ( me.role in ('owner', 'admin') or exists (select 1 from public.client_managers cm where cm.client_id = client_vault.client_id and cm.profile_id = me.id) ) ) );

drop policy if exists clients_select on public.clients;
create policy clients_select on public.clients for select to authenticated using (public.can_see_client(id));

drop policy if exists daily_reports_insert_own on public.daily_reports;
create policy daily_reports_insert_own on public.daily_reports for insert with check (author_id = (select public.current_profile_id()));

drop policy if exists daily_reports_select_all_as_hr_admin on public.daily_reports;
create policy daily_reports_select_all_as_hr_admin on public.daily_reports for select using ((public.current_profile_role() = 'admin') and public.in_my_org(author_id));

drop policy if exists daily_reports_select_all_as_owner on public.daily_reports;
create policy daily_reports_select_all_as_owner on public.daily_reports for select using ((public.current_profile_role() = 'owner') and public.in_my_org(author_id));

drop policy if exists daily_reports_select_as_supervisor on public.daily_reports;
create policy daily_reports_select_as_supervisor on public.daily_reports for select using ( exists ( select 1 from public.member_supervisors ms where ms.supervisor_id = (select public.current_profile_id()) and ms.member_id = daily_reports.author_id ) );

drop policy if exists daily_reports_select_department_as_manager on public.daily_reports;
create policy daily_reports_select_department_as_manager on public.daily_reports for select using ( author_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists daily_reports_select_own on public.daily_reports;
create policy daily_reports_select_own on public.daily_reports for select using (author_id = (select public.current_profile_id()));

drop policy if exists daily_reports_update_own on public.daily_reports;
create policy daily_reports_update_own on public.daily_reports FOR UPDATE USING (author_id = (select public.current_profile_id())) WITH CHECK (author_id = (select public.current_profile_id()));

drop policy if exists department_managers_delete on public.department_managers;
create policy department_managers_delete on public.department_managers for delete to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and exists (select 1 from public.departments d where d.id = department_managers.department_id and d.organization_id = (select public.current_organization_id())) );

drop policy if exists department_managers_insert on public.department_managers;
create policy department_managers_insert on public.department_managers for insert to authenticated with check ( (select public.current_profile_role()) in ('owner', 'admin') and exists (select 1 from public.departments d where d.id = department_managers.department_id and d.organization_id = (select public.current_organization_id())) );

drop policy if exists department_managers_select on public.department_managers;
create policy department_managers_select on public.department_managers for select to authenticated using ( department_id in ( select d.id from public.departments d where d.organization_id = (select public.current_organization_id()) ) );

drop policy if exists departments_delete_as_owner on public.departments;
create policy departments_delete_as_owner on public.departments for delete using ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id()));

drop policy if exists departments_select_all_authenticated on public.departments;
create policy departments_select_all_authenticated on public.departments for select to authenticated using (organization_id = (select public.current_organization_id()));

drop policy if exists departments_update_as_hr_admin on public.departments;
create policy departments_update_as_hr_admin on public.departments for update using ((public.current_profile_role() = 'admin') and organization_id = (select public.current_organization_id())) with check ((public.current_profile_role() = 'admin') and organization_id = (select public.current_organization_id()));

drop policy if exists departments_update_as_owner on public.departments;
create policy departments_update_as_owner on public.departments for update using ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id())) with check ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id()));

drop policy if exists departments_write_as_hr_admin on public.departments;
create policy departments_write_as_hr_admin on public.departments for insert with check ((public.current_profile_role() = 'admin') and organization_id = (select public.current_organization_id()));

drop policy if exists departments_write_as_owner on public.departments;
create policy departments_write_as_owner on public.departments for insert with check ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id()));

drop policy if exists email_log_select_as_owner_admin on public.email_log;
create policy email_log_select_as_owner_admin on public.email_log for select to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) );

drop policy if exists handbook_acks_insert_own on public.handbook_acks;
create policy handbook_acks_insert_own on public.handbook_acks for insert to authenticated with check ( profile_id = (select public.current_profile_id()) and exists ( select 1 from public.handbook_docs d where d.id = handbook_acks.doc_id and d.version = handbook_acks.version and d.version > 0 and d.archived_at is null ) );

drop policy if exists handbook_acks_select_as_owner_admin on public.handbook_acks;
create policy handbook_acks_select_as_owner_admin on public.handbook_acks for select to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and exists ( select 1 from public.handbook_docs d where d.id = handbook_acks.doc_id and d.organization_id = (select public.current_organization_id()) ) );

drop policy if exists handbook_acks_select_own on public.handbook_acks;
create policy handbook_acks_select_own on public.handbook_acks for select to authenticated using (profile_id = (select public.current_profile_id()));

drop policy if exists handbook_doc_audiences_delete_as_owner_admin on public.handbook_doc_audiences;
create policy handbook_doc_audiences_delete_as_owner_admin on public.handbook_doc_audiences for delete to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and exists ( select 1 from public.handbook_docs d where d.id = handbook_doc_audiences.doc_id and d.organization_id = (select public.current_organization_id()) ) );

drop policy if exists handbook_doc_audiences_insert_as_owner_admin on public.handbook_doc_audiences;
create policy handbook_doc_audiences_insert_as_owner_admin on public.handbook_doc_audiences for insert to authenticated with check ( (select public.current_profile_role()) in ('owner', 'admin') and exists ( select 1 from public.handbook_docs d where d.id = handbook_doc_audiences.doc_id and d.organization_id = (select public.current_organization_id()) ) );

drop policy if exists handbook_doc_audiences_select_as_owner_admin on public.handbook_doc_audiences;
create policy handbook_doc_audiences_select_as_owner_admin on public.handbook_doc_audiences for select to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and exists ( select 1 from public.handbook_docs d where d.id = handbook_doc_audiences.doc_id and d.organization_id = (select public.current_organization_id()) ) );

drop policy if exists handbook_doc_audiences_select_as_reader on public.handbook_doc_audiences;
create policy handbook_doc_audiences_select_as_reader on public.handbook_doc_audiences for select to authenticated using ((select public.can_read_handbook_doc(doc_id)));

drop policy if exists handbook_doc_audiences_update_as_owner_admin on public.handbook_doc_audiences;
create policy handbook_doc_audiences_update_as_owner_admin on public.handbook_doc_audiences for update to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and exists ( select 1 from public.handbook_docs d where d.id = handbook_doc_audiences.doc_id and d.organization_id = (select public.current_organization_id()) ) ) with check ( (select public.current_profile_role()) in ('owner', 'admin') and exists ( select 1 from public.handbook_docs d where d.id = handbook_doc_audiences.doc_id and d.organization_id = (select public.current_organization_id()) ) );

drop policy if exists handbook_docs_delete_as_owner_admin on public.handbook_docs;
create policy handbook_docs_delete_as_owner_admin on public.handbook_docs for delete to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) );

drop policy if exists handbook_docs_insert_as_owner_admin on public.handbook_docs;
create policy handbook_docs_insert_as_owner_admin on public.handbook_docs for insert to authenticated with check ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) );

drop policy if exists handbook_docs_select on public.handbook_docs;
create policy handbook_docs_select on public.handbook_docs for select to authenticated using ( organization_id = (select public.current_organization_id()) and (select public.can_read_handbook_doc(id)) );

drop policy if exists handbook_docs_update_as_owner_admin on public.handbook_docs;
create policy handbook_docs_update_as_owner_admin on public.handbook_docs for update to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) ) with check ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) );

drop policy if exists invitations_select_as_owner_admin on public.invitations;
create policy invitations_select_as_owner_admin on public.invitations for select to authenticated using ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) );

drop policy if exists invoice_items_select on public.invoice_items;
create policy invoice_items_select on public.invoice_items for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and public.can_see_client(i.client_id) and public.current_profile_finance()));

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated using (public.can_see_client(client_id) and public.current_profile_finance());

drop policy if exists leave_accruals_admin_all on public.leave_accruals;
create policy leave_accruals_admin_all on public.leave_accruals for all using ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(profile_id)) with check ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(profile_id));

drop policy if exists leave_accruals_manager_select on public.leave_accruals;
create policy leave_accruals_manager_select on public.leave_accruals for select using ( profile_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists leave_accruals_self_select on public.leave_accruals;
create policy leave_accruals_self_select on public.leave_accruals for select using (profile_id = (select public.current_profile_id()));

drop policy if exists leave_balance_adjustments_admin_insert on public.leave_balance_adjustments;
create policy leave_balance_adjustments_admin_insert on public.leave_balance_adjustments for insert with check ( (select public.current_profile_role()) in ('owner', 'admin') and public.in_my_org(profile_id) );

drop policy if exists leave_balance_adjustments_admin_read on public.leave_balance_adjustments;
create policy leave_balance_adjustments_admin_read on public.leave_balance_adjustments for select using ( (select public.current_profile_role()) in ('owner', 'admin') and public.in_my_org(profile_id) );

drop policy if exists leave_balance_adjustments_own_read on public.leave_balance_adjustments;
create policy leave_balance_adjustments_own_read on public.leave_balance_adjustments FOR SELECT TO authenticated USING (profile_id = (select public.current_profile_id()));

drop policy if exists leave_balances_admin_all on public.leave_balances;
create policy leave_balances_admin_all on public.leave_balances for all using ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id())) with check ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id()));

drop policy if exists leave_balances_manager_select on public.leave_balances;
create policy leave_balances_manager_select on public.leave_balances for select using ( profile_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists leave_balances_self_select on public.leave_balances;
create policy leave_balances_self_select on public.leave_balances for select using (profile_id = (select public.current_profile_id()));

drop policy if exists leave_requests_admin_all on public.leave_requests;
create policy leave_requests_admin_all on public.leave_requests for all using ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id())) with check ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id()));

drop policy if exists leave_requests_select_as_manager on public.leave_requests;
create policy leave_requests_select_as_manager on public.leave_requests for select to authenticated using ( profile_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists leave_requests_self_insert on public.leave_requests;
create policy leave_requests_self_insert on public.leave_requests for insert with check ( profile_id = (select public.current_profile_id()) and status = 'pending' and informed = true );

drop policy if exists leave_requests_self_select on public.leave_requests;
create policy leave_requests_self_select on public.leave_requests for select using (profile_id = (select public.current_profile_id()));

drop policy if exists member_supervisors_delete_as_owner_admin on public.member_supervisors;
create policy member_supervisors_delete_as_owner_admin on public.member_supervisors for delete using ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(member_id));

drop policy if exists member_supervisors_insert_as_owner_admin on public.member_supervisors;
create policy member_supervisors_insert_as_owner_admin on public.member_supervisors for insert with check ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(member_id));

drop policy if exists member_supervisors_select_as_owner_admin on public.member_supervisors;
create policy member_supervisors_select_as_owner_admin on public.member_supervisors for select using ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(member_id));

drop policy if exists member_supervisors_select_own_assignments on public.member_supervisors;
create policy member_supervisors_select_own_assignments on public.member_supervisors for select using (supervisor_id = (select public.current_profile_id()));

drop policy if exists member_supervisors_select_own_supervisors on public.member_supervisors;
create policy member_supervisors_select_own_supervisors on public.member_supervisors for select using (member_id = (select public.current_profile_id()));

drop policy if exists notice_audiences_select on public.notice_audiences;
create policy notice_audiences_select on public.notice_audiences for select to authenticated using ((select public.can_read_notice(notice_id)));

drop policy if exists notice_receipts_insert_own on public.notice_receipts;
create policy notice_receipts_insert_own on public.notice_receipts for insert to authenticated with check ( profile_id = (select public.current_profile_id()) and (select public.can_read_notice(notice_id)) );

drop policy if exists notice_receipts_select on public.notice_receipts;
create policy notice_receipts_select on public.notice_receipts for select to authenticated using ( profile_id = (select public.current_profile_id()) or exists ( select 1 from public.notices n where n.id = notice_receipts.notice_id and ( n.created_by = (select public.current_profile_id()) or ( (select public.current_profile_role()) in ('owner', 'admin') and n.organization_id = (select public.current_organization_id()) ) ) ) );

drop policy if exists notice_receipts_update_own on public.notice_receipts;
create policy notice_receipts_update_own on public.notice_receipts for update to authenticated using (profile_id = (select public.current_profile_id())) with check (profile_id = (select public.current_profile_id()));

drop policy if exists notice_rule_dismissals_own on public.notice_rule_dismissals;
create policy notice_rule_dismissals_own on public.notice_rule_dismissals for all to authenticated using (profile_id = (select public.current_profile_id())) with check (profile_id = (select public.current_profile_id()));

drop policy if exists notice_rules_select_org on public.notice_rules;
create policy notice_rules_select_org on public.notice_rules for select to authenticated using ( organization_id = (select public.current_organization_id()) );

drop policy if exists notices_select on public.notices;
create policy notices_select on public.notices for select to authenticated using ((select public.can_read_notice(id)));

drop policy if exists notifications_self_select on public.notifications;
create policy notifications_self_select on public.notifications for select using (profile_id = (select public.current_profile_id()));

drop policy if exists notifications_self_update on public.notifications;
create policy notifications_self_update on public.notifications for update using (profile_id = (select public.current_profile_id())) with check (profile_id = (select public.current_profile_id()));

drop policy if exists organization_settings_select_all_authenticated on public.organization_settings;
create policy organization_settings_select_all_authenticated on public.organization_settings for select to authenticated using (organization_id = (select public.current_organization_id()));

drop policy if exists organization_settings_update_as_owner_admin on public.organization_settings;
create policy organization_settings_update_as_owner_admin on public.organization_settings for update to authenticated using (((select public.current_profile_role()) in ('owner', 'admin')) and organization_id = (select public.current_organization_id())) with check (((select public.current_profile_role()) in ('owner', 'admin')) and organization_id = (select public.current_organization_id()));

drop policy if exists organizations_select_authenticated on public.organizations;
create policy organizations_select_authenticated on public.organizations for select to authenticated using (id in (select public.my_organization_ids()));

drop policy if exists organizations_update_as_owner on public.organizations;
create policy organizations_update_as_owner on public.organizations for update using ( (select public.current_profile_role()) = 'owner' and id = (select public.current_organization_id()) ) with check ( (select public.current_profile_role()) = 'owner' and id = (select public.current_organization_id()) );

drop policy if exists profile_departments_delete_as_owner_admin on public.profile_departments;
create policy profile_departments_delete_as_owner_admin on public.profile_departments for delete using ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(profile_id));

drop policy if exists profile_departments_insert_as_owner_admin on public.profile_departments;
create policy profile_departments_insert_as_owner_admin on public.profile_departments for insert with check ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(profile_id));

drop policy if exists profile_departments_select_as_manager on public.profile_departments;
create policy profile_departments_select_as_manager on public.profile_departments for select using (department_id = any(public.current_managed_department_ids()));

drop policy if exists profile_departments_select_as_owner_admin on public.profile_departments;
create policy profile_departments_select_as_owner_admin on public.profile_departments for select using ((public.current_profile_role() in ('owner', 'admin')) and public.in_my_org(profile_id));

drop policy if exists profile_departments_select_own on public.profile_departments;
create policy profile_departments_select_own on public.profile_departments for select using (profile_id = (select public.current_profile_id()));

drop policy if exists ppd_insert_self_or_leader on public.profile_personal_details;
create policy ppd_insert_self_or_leader on public.profile_personal_details for insert to authenticated with check ( (select public.current_profile_role()) is not null and organization_id = (select public.current_organization_id()) and ( profile_id = (select public.current_profile_id()) or (select public.current_profile_role()) in ('owner', 'admin') ) and exists ( select 1 from public.profiles target where target.id = profile_id and target.organization_id = organization_id ) );

drop policy if exists ppd_select_self_or_leader on public.profile_personal_details;
create policy ppd_select_self_or_leader on public.profile_personal_details for select to authenticated using ( (select public.current_profile_role()) is not null and ( profile_id = (select public.current_profile_id()) or ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) ) ) );

drop policy if exists ppd_update_self_or_leader on public.profile_personal_details;
create policy ppd_update_self_or_leader on public.profile_personal_details for update to authenticated using ( (select public.current_profile_role()) is not null and ( profile_id = (select public.current_profile_id()) or ( (select public.current_profile_role()) in ('owner', 'admin') and organization_id = (select public.current_organization_id()) ) ) ) with check ( organization_id = (select public.current_organization_id()) );

drop policy if exists profiles_select_all_as_hr_admin on public.profiles;
create policy profiles_select_all_as_hr_admin on public.profiles for select using ((public.current_profile_role() = 'admin') and organization_id = (select public.current_organization_id()));

drop policy if exists profiles_select_all_as_owner on public.profiles;
create policy profiles_select_all_as_owner on public.profiles for select using ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id()));

drop policy if exists profiles_select_as_supervisor on public.profiles;
create policy profiles_select_as_supervisor on public.profiles for select using ( exists ( select 1 from public.member_supervisors ms where ms.supervisor_id = (select public.current_profile_id()) and ms.member_id = profiles.id ) );

drop policy if exists profiles_select_department_as_manager on public.profiles;
create policy profiles_select_department_as_manager on public.profiles for select using ( id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select using (id = (select public.current_profile_id()));

drop policy if exists profiles_update_as_hr_admin on public.profiles;
create policy profiles_update_as_hr_admin on public.profiles for update using ((public.current_profile_role() = 'admin') and organization_id = (select public.current_organization_id())) with check ((public.current_profile_role() = 'admin') and organization_id = (select public.current_organization_id()));

drop policy if exists profiles_update_as_owner on public.profiles;
create policy profiles_update_as_owner on public.profiles for update using ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id())) with check ((public.current_profile_role() = 'owner') and organization_id = (select public.current_organization_id()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update using (id = (select public.current_profile_id())) with check (id = (select public.current_profile_id()));

drop policy if exists report_comments_insert_when_report_visible on public.report_comments;
create policy report_comments_insert_when_report_visible on public.report_comments FOR INSERT WITH CHECK ( author_id = (select public.current_profile_id()) AND EXISTS (SELECT 1 FROM public.daily_reports dr WHERE dr.id = report_id) );

drop policy if exists report_comments_select_when_report_visible on public.report_comments;
create policy report_comments_select_when_report_visible on public.report_comments FOR SELECT USING ((EXISTS (SELECT 1 FROM public.daily_reports dr WHERE dr.id = report_id)) and public.in_my_org(author_id));

drop policy if exists report_reactions_select_when_report_visible on public.report_reactions;
create policy report_reactions_select_when_report_visible on public.report_reactions for select to authenticated using ((exists (select 1 from public.daily_reports dr where dr.id = report_id)) and public.in_my_org(profile_id));

drop policy if exists report_templates_delete_as_admin on public.report_templates;
create policy report_templates_delete_as_admin on public.report_templates for delete using ((public.current_profile_role() in ('owner', 'admin')) and organization_id = (select public.current_organization_id()));

drop policy if exists report_templates_select_authenticated on public.report_templates;
create policy report_templates_select_authenticated on public.report_templates for select using (((select public.current_profile_id()) is not null) and organization_id = (select public.current_organization_id()));

drop policy if exists report_templates_update_as_admin on public.report_templates;
create policy report_templates_update_as_admin on public.report_templates for update using ((public.current_profile_role() in ('owner', 'admin')) and organization_id = (select public.current_organization_id()));

drop policy if exists report_templates_write_as_admin on public.report_templates;
create policy report_templates_write_as_admin on public.report_templates for insert with check ((public.current_profile_role() in ('owner', 'admin')) and organization_id = (select public.current_organization_id()));

drop policy if exists shift_assignments_admin_all on public.shift_assignments;
create policy shift_assignments_admin_all on public.shift_assignments for all using ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id())) with check ((public.current_profile_role() in ('owner', 'admin')) and org_id = (select public.current_organization_id()));

drop policy if exists shift_assignments_manager_select on public.shift_assignments;
create policy shift_assignments_manager_select on public.shift_assignments for select using ( profile_id in ( select pd.profile_id from public.profile_departments pd where pd.department_id = any(public.current_managed_department_ids()) ) );

drop policy if exists shift_assignments_self_select on public.shift_assignments;
create policy shift_assignments_self_select on public.shift_assignments for select using (profile_id = (select public.current_profile_id()));

drop policy if exists system_events_select_as_owner_admin on public.system_events;
create policy system_events_select_as_owner_admin on public.system_events for select to authenticated using (((select public.current_profile_role()) in ('owner', 'admin')) and organization_id = (select public.current_organization_id()));

drop policy if exists task_audiences_select on public.task_audiences;
create policy task_audiences_select on public.task_audiences for select to authenticated using ((select public.can_read_task(task_id)));

drop policy if exists task_helpers_select on public.task_helpers;
create policy task_helpers_select on public.task_helpers for select to authenticated using ((select public.can_read_task(task_id)));

drop policy if exists task_steps_select on public.task_steps;
create policy task_steps_select on public.task_steps for select to authenticated using ((select public.can_read_task(task_id)));

drop policy if exists task_updates_select on public.task_updates;
create policy task_updates_select on public.task_updates for select to authenticated using ((select public.can_read_task(task_id)));

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using ((select public.can_read_task(id)));

drop policy if exists template_fields_delete_as_admin on public.template_fields;
create policy template_fields_delete_as_admin on public.template_fields for delete using ((public.current_profile_role() in ('owner', 'admin')) and exists (select 1 from public.report_templates rt where rt.id = template_fields.template_id and rt.organization_id = (select public.current_organization_id())));

drop policy if exists template_fields_select_authenticated on public.template_fields;
create policy template_fields_select_authenticated on public.template_fields for select using (((select public.current_profile_id()) is not null) and exists (select 1 from public.report_templates rt where rt.id = template_fields.template_id and rt.organization_id = (select public.current_organization_id())));

drop policy if exists template_fields_update_as_admin on public.template_fields;
create policy template_fields_update_as_admin on public.template_fields for update using ((public.current_profile_role() in ('owner', 'admin')) and exists (select 1 from public.report_templates rt where rt.id = template_fields.template_id and rt.organization_id = (select public.current_organization_id())));

drop policy if exists template_fields_write_as_admin on public.template_fields;
create policy template_fields_write_as_admin on public.template_fields for insert with check ((public.current_profile_role() in ('owner', 'admin')) and exists (select 1 from public.report_templates rt where rt.id = template_fields.template_id and rt.organization_id = (select public.current_organization_id())));
