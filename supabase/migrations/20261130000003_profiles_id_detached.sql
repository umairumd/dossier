-- Profiles are memberships, not accounts (20261130000001). A profile's id
-- was still bound to auth.users(id), which blocks the second profile an
-- account gets when it joins or creates another organization. The account
-- link lives on profiles.user_id (cascades on account deletion); the id is
-- now the profile's own.

alter table public.profiles drop constraint if exists profiles_id_fkey;

alter table public.profiles alter column id set default gen_random_uuid();

comment on column public.profiles.id is
  'Membership id: one row per account per organization. The account is profiles.user_id.';

-- An organization with no members is a stray from a failed creation.
delete from public.organizations o
where not exists (select 1 from public.profiles p where p.organization_id = o.id);
