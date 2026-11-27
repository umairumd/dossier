-- Account lookups by PROFILE id (Nov 2026, multi-organization).
--
-- A profile is no longer the account: these two functions take profile ids
-- and join through profiles.user_id, so callers keep passing the ids every
-- table references. Service role only.

create or replace function public.account_emails(p_ids uuid[])
returns table (id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, u.email::text
  from public.profiles p
  join auth.users u on u.id = p.user_id
  where p.id = any (p_ids) and u.email is not null;
$$;
revoke all on function public.account_emails(uuid[]) from public, anon, authenticated;
grant execute on function public.account_emails(uuid[]) to service_role;

-- The People list: email and sign-in facts for one organization's profiles,
-- instead of paging through every account on the platform.
create or replace function public.account_summaries(p_ids uuid[])
returns table (id uuid, email text, email_confirmed_at timestamptz, last_sign_in_at timestamptz, invited_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, u.email::text, u.email_confirmed_at, u.last_sign_in_at, u.invited_at
  from public.profiles p
  join auth.users u on u.id = p.user_id
  where p.id = any (p_ids);
$$;
revoke all on function public.account_summaries(uuid[]) from public, anon, authenticated;
grant execute on function public.account_summaries(uuid[]) to service_role;
