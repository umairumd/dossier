-- Company holidays as days of their own. "Mark day as holiday" in
-- Attendance already gives everyone a holiday record; this also records the
-- day itself, so Track Reports, Team Reports and Home know no reports are
-- expected from anyone that day, including people left out of attendance
-- and people who join later.
--
-- Read and written by the server only (after its own checks).
-- Past holidays are filled in from attendance: a day on which three or more
-- people have a holiday record.
-- Run after 20261126000001.

create table if not exists public.org_holidays (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  date date not null,
  name text constraint org_holidays_name_check check (name is null or char_length(name) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (organization_id, date)
);

alter table public.org_holidays enable row level security;
revoke all on public.org_holidays from anon, authenticated;

insert into public.org_holidays (organization_id, date, name)
select org_id, date, max(holiday_name)
from public.attendance_records
where status = 'holiday'
group by org_id, date
having count(*) >= 3
on conflict do nothing;

-- Check: should return 1.
-- select count(*) from pg_tables where schemaname = 'public' and tablename = 'org_holidays';
