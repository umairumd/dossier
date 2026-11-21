-- Hiring: one opening per role, with shared question sets.
--
-- Every role (Assistant HR, SEO Expert, Video Editor ...) is its own
-- opening: its own questions, its own on/off switch, and it can take
-- full-time and internship applicants at once. Questions every role asks
-- live once, in shared sets, and are put together with the role's own
-- questions when its form is published:
--
--   basics      name, email, WhatsApp, city, CV, source (everyone)
--   full_time   start date, 1-year commitment, salary range
--   internship  student or graduate, office daily, 3-month commitment
--   part_time   (empty until needed)
--   closing     "anything else?" at the end
--
-- Editing a shared set changes every role's form at its next publish.
-- Run after 20261128000002.

create table if not exists public.hiring_question_sets (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null
    constraint hiring_question_sets_key_check check (key in ('basics', 'full_time', 'internship', 'part_time', 'closing')),
  title text not null constraint hiring_question_sets_title_check check (char_length(title) between 1 and 120),
  questions jsonb not null default '[]'::jsonb
    constraint hiring_question_sets_questions_check check (jsonb_typeof(questions) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (organization_id, key)
);

alter table public.hiring_question_sets enable row level security;
revoke all on public.hiring_question_sets from anon, authenticated;

-- Which shared sets a role's form includes. A remote role with its own
-- detailed form can leave some out.
alter table public.hiring_openings
  add column if not exists shared_sets text[] not null default array['basics', 'full_time', 'internship', 'part_time', 'closing']::text[];

-- Salary is asked as a range: expected_salary is the minimum.
alter table public.hiring_applications
  add column if not exists expected_salary_max numeric(12, 2)
    constraint hiring_applications_salary_max_check check (expected_salary_max is null or expected_salary_max >= 0);

-- Check: should return 1.
-- select count(*) from pg_tables where schemaname = 'public' and tablename = 'hiring_question_sets';
