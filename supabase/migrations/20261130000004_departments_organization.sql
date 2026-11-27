-- Departments made from the app after the September backfill were saved
-- without an organization (the insert never set it). Since every policy is
-- scoped by organization (20261130000001) those rows were hidden, not lost:
-- their members and managers still point at them. Attach them to the
-- organization their members belong to, and require it from now on.

update public.departments d
set organization_id = coalesce(
  (
    select p.organization_id
    from public.profile_departments pd
    join public.profiles p on p.id = pd.profile_id
    where pd.department_id = d.id and p.organization_id is not null
    group by p.organization_id
    order by count(*) desc
    limit 1
  ),
  (select o.id from public.organizations o order by o.created_at limit 1)
)
where d.organization_id is null;

alter table public.departments alter column organization_id set not null;

-- Names are unique within an organization, not across the platform.
alter table public.departments drop constraint if exists departments_name_key;
create unique index if not exists departments_org_name_key
  on public.departments (organization_id, lower(name));
