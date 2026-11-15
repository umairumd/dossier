-- People could change almost any column on their own profile.
--
-- profiles_update_own lets a signed-in person update their own row, and RLS
-- works on rows, not columns. Triggers protected only role and ask_me_about,
-- so anyone could call the API directly and change is_reporting, is_remote,
-- designation, exclude_from_attendance, contract_start, organization_id,
-- is_active and more.
--
-- This trigger limits what a person who is not an owner or admin can change
-- on a profile to the fields the app lets them edit:
--
--   full_name                  Settings > Profile
--   date_of_birth              once: only while it is still empty (first
--                              sign-in or Settings). After that an owner or
--                              admin changes it.
--   avatar                     the buddy (saveMyAvatar)
--   has_onboarded              first sign-in, and only from false to true
--   last_seen_at               the activity heartbeat
--
-- Everything else is refused, including columns added later (the check
-- compares the whole row, so a new column is protected by default).
--
-- Not restricted:
--   - owners and admins (their edits go through profiles_update_as_owner /
--     profiles_update_as_hr_admin; role changes keep their own trigger)
--   - the service role, the SQL editor and pg_cron (no auth.uid())
--   - changes made by another trigger, e.g. the leave ledger keeping
--     profiles.leave_balance in step (pg_trigger_depth() > 1)
--
-- Run after 20261116000001.

create or replace function public.enforce_profile_self_update_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed constant text[] := array[
    'full_name', 'date_of_birth', 'avatar', 'has_onboarded', 'last_seen_at'
  ];
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if coalesce((select public.current_profile_role()), '') in ('owner', 'admin') then
    return new;
  end if;

  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'You can only change your name, date of birth and buddy on your profile.'
      using errcode = '42501';
  end if;

  if old.date_of_birth is not null
     and new.date_of_birth is distinct from old.date_of_birth then
    raise exception 'Your date of birth is already set. Ask an owner or admin to change it.'
      using errcode = '42501';
  end if;

  if old.has_onboarded and not new.has_onboarded then
    raise exception 'Onboarding cannot be undone.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function public.enforce_profile_self_update_columns() is
  'Limits what a person who is not an owner or admin can change on a profile to full_name, date_of_birth (only while empty), avatar, has_onboarded (false to true) and last_seen_at.';

drop trigger if exists profiles_self_update_guard on public.profiles;

create trigger profiles_self_update_guard
  before update on public.profiles
  for each row
  execute function public.enforce_profile_self_update_columns();
