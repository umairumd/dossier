-- Dossier's own invitation links.
--
-- Until now an invitation was a Supabase one-time sign-in token. That token
-- expires on Supabase's schedule, is replaced by any newer link or password
-- reset, and is gone after one use, so links kept arriving dead.
--
-- An invitation is now a row here. The link carries a long random code; only
-- its SHA-256 fingerprint is stored, so reading this table does not let
-- anyone sign in. A link works for 7 days and keeps working until the person
-- has finished setting up their account, however many times it is opened or
-- "Continue" is pressed. The Supabase token is created and used inside the
-- same request when Continue is pressed (lib/invites/accept.ts).
--
-- Written only by the server (service role). Owners and admins can read the
-- rows for their own organization.
-- Run after 20261118000001.

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- SHA-256 of the code in the link, hex.
  token_hash text not null
    constraint invitations_token_hash_check check (char_length(token_hash) = 64),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- Set by an owner or admin, or when the person's email is changed.
  revoked_at timestamptz,
  -- Set when the person finishes onboarding.
  accepted_at timestamptz,
  -- How the link has been used, for the Invitations page.
  open_count integer not null default 0,
  last_opened_at timestamptz,
  continue_count integer not null default 0,
  last_continued_at timestamptz,
  -- Continue presses in the current hour, to stop a link being hammered.
  window_started_at timestamptz,
  window_count integer not null default 0,
  -- Why the last Continue was refused, if it was.
  last_failure text
    constraint invitations_last_failure_check check (last_failure is null or char_length(last_failure) <= 200)
);

comment on table public.invitations is
  'Invitation links. token_hash is the SHA-256 of the code in the link; a link is valid until expires_at, revoked_at, or the person finishes onboarding.';

create unique index if not exists invitations_token_hash_key on public.invitations (token_hash);
create index if not exists invitations_profile_idx on public.invitations (profile_id, created_at desc);
create index if not exists invitations_org_idx on public.invitations (organization_id);

alter table public.invitations enable row level security;

create policy invitations_select_as_owner_admin
  on public.invitations for select
  to authenticated
  using (
    (select public.current_profile_role()) in ('owner', 'admin')
    and organization_id = (
      select p.organization_id from public.profiles p where p.id = (select auth.uid())
    )
  );

revoke all on public.invitations from anon;
revoke insert, update, delete on public.invitations from authenticated;
