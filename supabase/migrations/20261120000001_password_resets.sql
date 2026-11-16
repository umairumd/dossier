-- Dossier's own password reset links, and two lookups for sending email.
--
-- Until now a reset link was a Supabase one-time token: it died if a second
-- reset was asked for, if a mail scanner pressed Continue first, or when
-- Supabase's own expiry ran out. Invitations had the same weakness and were
-- moved to their own table in 20261119000001; this does the same for resets.
--
-- A reset is a row here. The link carries a long random code; only its
-- SHA-256 fingerprint is stored. A link works for one hour. Opening it, or
-- pressing Continue, does not use it up: only choosing a new password does,
-- and that closes every reset link the person still has.
--
-- Written and read only by the server (service role). Nobody signed in can
-- see this table.
-- Run after 20261119000001.

create table if not exists public.password_resets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- SHA-256 of the code in the link, hex.
  token_hash text not null
    constraint password_resets_token_hash_check check (char_length(token_hash) = 64),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- Set when the person chooses a new password.
  used_at timestamptz,
  continue_count integer not null default 0,
  last_continued_at timestamptz,
  -- Continue presses in the current hour, to stop a link being hammered.
  window_started_at timestamptz,
  window_count integer not null default 0,
  -- Why the last Continue was refused, if it was.
  last_failure text
    constraint password_resets_last_failure_check check (last_failure is null or char_length(last_failure) <= 200)
);

comment on table public.password_resets is
  'Password reset links. token_hash is the SHA-256 of the code in the link; a link is valid until expires_at or until the person sets a new password.';

create unique index if not exists password_resets_token_hash_key on public.password_resets (token_hash);
create index if not exists password_resets_profile_idx on public.password_resets (profile_id, created_at desc);

-- Row level security on with no policy: only the service role gets in.
alter table public.password_resets enable row level security;
revoke all on public.password_resets from anon, authenticated;

-- Which account an email address belongs to. Used when someone asks for a
-- reset link. Server only: signed-in users must not be able to test whether
-- an address has an account.
create or replace function public.account_id_for_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
  limit 1
$$;

revoke all on function public.account_id_for_email(text) from public, anon, authenticated;
grant execute on function public.account_id_for_email(text) to service_role;

-- The email addresses for a list of people, in one query, for emails that go
-- to many people at once (announcements). Server only.
create or replace function public.account_emails(p_ids uuid[])
returns table (id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.email::text
  from auth.users u
  where u.id = any (p_ids) and u.email is not null
$$;

revoke all on function public.account_emails(uuid[]) from public, anon, authenticated;
grant execute on function public.account_emails(uuid[]) to service_role;

-- Check: should return 2.
-- select count(*) from pg_proc where proname in ('account_id_for_email', 'account_emails');
