-- When someone finished setting up their account.
--
-- Reports were expected from the day an account was created, which is the
-- day the invitation was sent. Someone invited on Monday who first signed in
-- on Wednesday was counted as missing Monday's and Tuesday's reports, and
-- anyone who joined after the deadline was "past due" within minutes.
--
-- onboarded_at records the moment setup was finished. Reports are expected
-- from the day after it (see lib/reports/join-day.ts). created_at keeps its
-- meaning: when the account was created.
--
-- People who are already set up get their created_at, so nothing changes for
-- them. The column is set once by the server when onboarding finishes;
-- profiles_self_update_guard already stops people changing any column that
-- is not on its short list, so nobody can move their own date.
-- Run after 20261121000001.

alter table public.profiles
  add column if not exists onboarded_at timestamptz;

comment on column public.profiles.onboarded_at is
  'When the person finished setting up their account. Reports are expected from the day after.';

update public.profiles
set onboarded_at = created_at
where has_onboarded and onboarded_at is null;

-- Check: should return 0.
-- select count(*) from public.profiles where has_onboarded and onboarded_at is null;
