-- Email log: one row per email the app tries to send (lib/email/send.ts).
-- It is the record of what went out, the counter behind the daily sending
-- cap, and the guard against sending the same email twice (dedupe_key).
-- Written only by the server (service role). Owners and admins can read it.
-- Run after 20261115000001.

create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete set null,
  profile_id uuid references public.profiles (id) on delete set null,
  recipient text not null
    constraint email_log_recipient_check check (char_length(recipient) between 3 and 320),
  -- What the email is, e.g. 'invite', 'test', 'report_reminder'.
  type text not null
    constraint email_log_type_check check (char_length(type) between 1 and 60),
  -- 'essential' (invites, sign-in) is never held back by the daily cap.
  priority text not null default 'normal'
    constraint email_log_priority_check check (priority in ('essential', 'normal')),
  subject text not null
    constraint email_log_subject_check check (char_length(subject) <= 300),
  status text not null default 'sending'
    constraint email_log_status_check
    check (status in ('sending', 'sent', 'failed', 'skipped_cap', 'skipped_config')),
  -- The provider's id for the message, for looking it up in Resend.
  provider_id text,
  error text,
  -- Set when the same email must never go twice, e.g.
  -- 'report_reminder:<profile id>:2026-11-16'.
  dedupe_key text
    constraint email_log_dedupe_key_check check (dedupe_key is null or char_length(dedupe_key) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.email_log is
  'Every email the app tried to send, with its outcome. Counted for the daily cap; dedupe_key stops repeats.';

-- The cap counts recent rows; the newest rows are also what people look at.
create index if not exists email_log_created_idx on public.email_log (created_at desc);
create index if not exists email_log_profile_idx on public.email_log (profile_id)
  where profile_id is not null;
create unique index if not exists email_log_dedupe_key on public.email_log (dedupe_key)
  where dedupe_key is not null;

alter table public.email_log enable row level security;

create policy email_log_select_as_owner_admin
  on public.email_log for select
  to authenticated
  using (
    (select public.current_profile_role()) in ('owner', 'admin')
    and (
      organization_id is null
      or organization_id = (
        select p.organization_id from public.profiles p where p.id = (select auth.uid())
      )
    )
  );

revoke insert, update, delete on public.email_log from anon, authenticated;
