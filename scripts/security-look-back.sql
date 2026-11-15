-- Look back: were the gaps closed in November 2026 used before the fix?
-- Read-only. Paste one query at a time into the Supabase SQL editor.
-- An empty result is the good answer. A row is a question to ask, not proof
-- of anything: each query lists the innocent explanations.

-- 1. Reports whose date is not the day they were submitted (backdating).
--    Innocent: demo or seed data; reports from before the organization time
--    zone was set, when "today" was counted in UTC (a report sent between
--    midnight and 5 am Pakistan time got the previous day's date).
select r.report_date,
       (r.submitted_at at time zone s.timezone)::date as submitted_on,
       p.full_name,
       r.submitted_at
from public.daily_reports r
join public.profiles p on p.id = r.author_id
cross join (select timezone from public.organization_settings limit 1) s
where (r.submitted_at at time zone s.timezone)::date <> r.report_date
order by r.submitted_at desc;

-- 2. Reports whose "submitted" time was set by hand (it normally equals the
--    moment the row was created). Innocent: demo or seed data.
select r.report_date, p.full_name, r.submitted_at, r.created_at
from public.daily_reports r
join public.profiles p on p.id = r.author_id
where abs(extract(epoch from (r.submitted_at - r.created_at))) > 120
order by r.created_at desc;

-- 3. Attendance entered by someone who is not an owner or admin today.
--    Innocent: the person was an admin when they entered it.
select a.date, person.full_name as person, a.status, a.fine_amount,
       writer.full_name as recorded_by, writer.role as recorder_role_now
from public.attendance_records a
join public.profiles writer on writer.id = a.recorded_by
join public.profiles person on person.id = a.profile_id
where a.source = 'manual'
  and writer.role not in ('owner', 'admin')
order by a.date desc;

-- 4. Leave requests decided by someone who is not an owner or admin today.
--    Innocent: the person was an admin when they decided it.
select l.id, person.full_name as person, l.status,
       reviewer.full_name as reviewed_by, reviewer.role as reviewer_role_now
from public.leave_requests l
join public.profiles reviewer on reviewer.id = l.reviewed_by
join public.profiles person on person.id = l.profile_id
where reviewer.role not in ('owner', 'admin');

-- 5. People who are excluded from reporting or attendance, or marked
--    remote. Not a finding by itself: read the list and confirm each one was
--    set by an owner or admin on purpose.
select full_name, role, designation, is_reporting, exclude_from_attendance,
       is_remote, employment_type
from public.profiles
where archived_at is null
  and (is_reporting = false or exclude_from_attendance = true or is_remote = true)
order by full_name;

-- 6. Profiles outside the organization. Expect one organization and no
--    profiles without one.
select count(distinct organization_id) as organizations,
       count(*) filter (where organization_id is null) as without_organization
from public.profiles;
