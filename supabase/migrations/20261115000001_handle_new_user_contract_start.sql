-- Inviting a person failed with "Failed to create the invitation."
--
-- 20261028000005 made profiles.contract_start required, but the signup
-- trigger (handle_new_user) still inserted a profile with only id, name and
-- role. The insert broke the not-null rule, so auth.admin.createUser() was
-- rejected with "Database error creating new user".
--
-- The trigger now sets contract_start to the first day of the current month.
-- inviteEmployee() overwrites it right after with the same rule
-- (firstOfMonthContaining), so nothing else changes. The column also gets
-- the same default, so any other path that inserts a profile keeps working.
--
-- Run after 20261103000002.

alter table public.profiles
  alter column contract_start set default (date_trunc('month', now())::date);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role, contract_start)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email, 'New user'),
    'member',
    date_trunc('month', now())::date
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Creates a matching profiles row whenever a new auth.users row is inserted: role = member, contract_start = first day of the current month, no department until an owner or admin assigns one.';
