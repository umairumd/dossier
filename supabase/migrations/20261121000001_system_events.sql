-- System events: server errors, kept where owners and admins can read them.
--
-- Until now an error on the live site only existed in the Vercel logs (which
-- expire) and, if ERROR_ALERT_EMAIL is set, in one email a day. This table
-- keeps them for the System log page (Activity > System log), next to the
-- email log and sign-in link problems, so "why did that fail?" can be
-- answered from inside Dossier.
--
-- The same error on the same day is one row with a count, so a failure that
-- happens a thousand times is still one line. Written only by the server
-- (service role) through record_system_error().
-- Run after 20261120000001.

create table if not exists public.system_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'error'
    constraint system_events_kind_check check (kind in ('error')),
  -- The page or route it happened on, e.g. '/reports'.
  source text not null
    constraint system_events_source_check check (char_length(source) <= 300),
  method text
    constraint system_events_method_check check (method is null or char_length(method) <= 10),
  -- 'render', 'action', 'route' ... as Next.js reports it.
  route_type text
    constraint system_events_route_type_check check (route_type is null or char_length(route_type) <= 40),
  message text not null
    constraint system_events_message_check check (char_length(message) <= 500),
  -- Next.js's reference for the error: search the Vercel logs for it.
  digest text
    constraint system_events_digest_check check (digest is null or char_length(digest) <= 100),
  -- Same place + same message = same signature.
  signature text not null
    constraint system_events_signature_check check (char_length(signature) between 1 and 200),
  day date not null default (now() at time zone 'utc')::date,
  count integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

comment on table public.system_events is
  'Server errors for the System log page. One row per error per day, with a count.';

create unique index if not exists system_events_day_signature_key on public.system_events (day, signature);
create index if not exists system_events_last_seen_idx on public.system_events (last_seen_at desc);

alter table public.system_events enable row level security;

create policy system_events_select_as_owner_admin
  on public.system_events for select
  to authenticated
  using ((select public.current_profile_role()) in ('owner', 'admin'));

revoke all on public.system_events from anon;
revoke insert, update, delete on public.system_events from authenticated;

-- Records an error, or counts it again if it has already happened today.
create or replace function public.record_system_error(
  p_source text,
  p_method text,
  p_route_type text,
  p_message text,
  p_digest text,
  p_signature text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.system_events (source, method, route_type, message, digest, signature)
  values (
    left(p_source, 300),
    left(p_method, 10),
    left(p_route_type, 40),
    left(p_message, 500),
    left(p_digest, 100),
    left(p_signature, 200)
  )
  on conflict (day, signature) do update
    set count = public.system_events.count + 1,
        last_seen_at = now(),
        digest = coalesce(excluded.digest, public.system_events.digest)
$$;

revoke all on function public.record_system_error(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_system_error(text, text, text, text, text, text) to service_role;

-- Check: should return 1.
-- select count(*) from pg_policies where tablename = 'system_events';
