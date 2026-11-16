-- Personal details collected at onboarding: phone, home city, an emergency
-- contact, blood group and an optional medical note.
--
-- They live in their own table, not on profiles, because profiles is read
-- widely (teammates, managers, lists) and these must not be. Only the person
-- themselves and their organization's owners and admins can read or change
-- a row. A manager sees a team member's phone number only, through the
-- server (service role) after it has checked they manage that person.
-- Run after 20261116000006.

create table if not exists public.profile_personal_details (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  phone text
    constraint ppd_phone_check check (phone is null or char_length(phone) between 5 and 30),
  home_city text
    constraint ppd_home_city_check check (home_city is null or char_length(home_city) <= 80),
  emergency_contact_name text
    constraint ppd_ec_name_check check (emergency_contact_name is null or char_length(emergency_contact_name) <= 120),
  emergency_contact_relationship text
    constraint ppd_ec_relationship_check
    check (emergency_contact_relationship is null or char_length(emergency_contact_relationship) <= 60),
  emergency_contact_phone text
    constraint ppd_ec_phone_check
    check (emergency_contact_phone is null or char_length(emergency_contact_phone) between 5 and 30),
  blood_group text
    constraint ppd_blood_group_check
    check (blood_group is null or blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  medical_note text
    constraint ppd_medical_note_check check (medical_note is null or char_length(medical_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profile_personal_details is
  'Private personal details (phone, emergency contact, blood group). Readable only by the person and their owners/admins.';

create index if not exists profile_personal_details_org_idx
  on public.profile_personal_details (organization_id);

alter table public.profile_personal_details enable row level security;

-- current_profile_role() is null for a deactivated or archived account, so
-- every policy below also shuts those out.

create policy ppd_select_self_or_leader
  on public.profile_personal_details for select
  to authenticated
  using (
    (select public.current_profile_role()) is not null
    and (
      profile_id = (select auth.uid())
      or (
        (select public.current_profile_role()) in ('owner', 'admin')
        and organization_id = (
          select p.organization_id from public.profiles p where p.id = (select auth.uid())
        )
      )
    )
  );

create policy ppd_insert_self_or_leader
  on public.profile_personal_details for insert
  to authenticated
  with check (
    (select public.current_profile_role()) is not null
    and organization_id = (
      select p.organization_id from public.profiles p where p.id = (select auth.uid())
    )
    and (
      profile_id = (select auth.uid())
      or (select public.current_profile_role()) in ('owner', 'admin')
    )
    -- The row must be for someone in the same organization.
    and exists (
      select 1 from public.profiles target
      where target.id = profile_id and target.organization_id = organization_id
    )
  );

create policy ppd_update_self_or_leader
  on public.profile_personal_details for update
  to authenticated
  using (
    (select public.current_profile_role()) is not null
    and (
      profile_id = (select auth.uid())
      or (
        (select public.current_profile_role()) in ('owner', 'admin')
        and organization_id = (
          select p.organization_id from public.profiles p where p.id = (select auth.uid())
        )
      )
    )
  )
  with check (
    organization_id = (
      select p.organization_id from public.profiles p where p.id = (select auth.uid())
    )
  );

-- Nobody deletes a row from the app; it goes when the profile goes.
revoke delete on public.profile_personal_details from anon, authenticated;
revoke all on public.profile_personal_details from anon;

-- profile_id and organization_id never change once the row exists.
create or replace function public.ppd_guard_keys()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.profile_id is distinct from old.profile_id
     or new.organization_id is distinct from old.organization_id then
    raise exception 'These details cannot be moved to another person.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ppd_guard_keys on public.profile_personal_details;
create trigger ppd_guard_keys
  before update on public.profile_personal_details
  for each row execute function public.ppd_guard_keys();
