-- Two-step sign-in (an authenticator app code after the password).
--
-- Supabase Auth records the factor and marks a session "aal2" once the code
-- has been entered. The app sends a session that still needs its code to
-- /mfa, but the app is not the only way in: anyone holding a password can
-- call the database directly with a password-only ("aal1") token. So the
-- database has to refuse as well.
--
-- current_profile_role() is what nearly every policy asks ("is this an
-- owner, admin or manager?"). It now also returns null when the person has
-- two-step sign-in turned on and this session has not passed it. A stolen
-- password alone then gets no role-based access at all: no other people's
-- reports, attendance, leave or personal details. What remains readable is
-- the person's own rows, exactly as for a deactivated account.
--
-- Nothing changes for people who have not turned two-step sign-in on.
-- Run after 20261117000001.

create or replace function public.current_profile_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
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

comment on function public.current_profile_role() is
  'The requesting user''s own role, read bypassing RLS. Null when the profile is inactive or archived, or when the person has two-step sign-in on and this session has not entered its code, so those sessions lose every role-based permission.';
