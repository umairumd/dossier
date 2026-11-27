-- Thumbs up on daily reports (Nov 2026). One per person per report; whoever
-- can see a report can give one (the subquery runs under the caller's own
-- daily_reports policy, as comments do). Writes go through the server
-- action, which also notifies the author.
create table if not exists public.report_reactions (
  report_id uuid not null references public.daily_reports (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, profile_id)
);
create index if not exists report_reactions_profile_idx on public.report_reactions (profile_id);

alter table public.report_reactions enable row level security;

drop policy if exists report_reactions_select_when_report_visible on public.report_reactions;
create policy report_reactions_select_when_report_visible
  on public.report_reactions for select
  to authenticated
  using (exists (select 1 from public.daily_reports dr where dr.id = report_id));

grant select on public.report_reactions to authenticated;
revoke insert, update, delete on public.report_reactions from authenticated;

alter type public.notification_type add value if not exists 'report_reaction';
alter type public.activity_event_type add value if not exists 'report_reacted';
