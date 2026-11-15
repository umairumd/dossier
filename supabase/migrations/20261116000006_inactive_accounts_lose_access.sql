-- A deactivated or archived person kept their role until their token ran out.
--
-- Deactivating bans the account in Supabase Auth, which stops new sign-ins
-- and token refreshes, but a token already issued stays valid until it
-- expires (an hour by default). During that time current_profile_role()
-- still returned 'owner', 'admin' or 'manager', so every policy that asks
-- for a role kept granting access.
--
-- current_profile_role() now returns null for a profile that is inactive or
-- archived. Every "role = ..." and "role in (...)" policy then says no at
-- once. What remains for the rest of the token's life is the person's own
-- rows (their profile, their reports), and the app sends them to
-- /deactivated on the next page load.
--
-- The role trigger is tightened to match: a null role is treated as "not an
-- owner or admin" for a signed-in caller. The service role (no auth.uid())
-- is still allowed to change roles.
--
-- Run after 20261116000005.

create or replace function public.current_profile_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid()
    and is_active = true
    and archived_at is null;
$$;

comment on function public.current_profile_role() is
  'The requesting user''s own role, read bypassing RLS to avoid recursive policy evaluation. Null when the profile is inactive or archived, so a deactivated account loses every role-based permission at once.';

create or replace function public.enforce_profile_role_immutability()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is not null
     and coalesce((select public.current_profile_role()), '') not in ('owner', 'admin')
     and new.role is distinct from old.role then
    raise exception
      'role can only be changed by an owner or admin';
  end if;
  return new;
end;
$$;
