-- Reports could be backdated or rewritten through the API.
--
-- daily_reports_insert_own only checked the author, and
-- daily_reports_update_own had no date limit. A person could insert a report
-- for any past day with any submitted_at, or rewrite an old report. Streaks,
-- on-time rates, buddy unlocks and the exported employee record all trust
-- these rows.
--
-- For anyone signed in (the service role, the SQL editor and seed scripts
-- have no auth.uid() and are not affected):
--
--   insert   the report is always for today in the organization's time zone,
--            submitted now. Whatever date or time was sent is replaced.
--   update   only today's report, and only its answers: the author, the
--            date, the submitted time and the template stay as they were.
--
-- This is what the app already does (submitDailyReport, updateDailyReport);
-- the database now holds the same line.
--
-- Run after 20261116000003.

create or replace function public.enforce_daily_report_today_only()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tz text;
  today date;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  select s.timezone into tz from public.organization_settings s limit 1;
  today := (now() at time zone coalesce(nullif(btrim(tz), ''), 'UTC'))::date;

  if tg_op = 'INSERT' then
    new.report_date := today;
    new.submitted_at := now();
    new.created_at := now();
    return new;
  end if;

  if old.report_date <> today then
    raise exception 'You can only edit today''s report.'
      using errcode = '42501';
  end if;

  new.id := old.id;
  new.author_id := old.author_id;
  new.report_date := old.report_date;
  new.submitted_at := old.submitted_at;
  new.created_at := old.created_at;
  new.template_id := old.template_id;
  return new;
end;
$$;

comment on function public.enforce_daily_report_today_only() is
  'For signed-in callers: a new report is for today (organization time zone) and submitted now; only today''s report can be edited, and only its answers.';

drop trigger if exists daily_reports_today_only on public.daily_reports;

create trigger daily_reports_today_only
  before insert or update on public.daily_reports
  for each row
  execute function public.enforce_daily_report_today_only();
