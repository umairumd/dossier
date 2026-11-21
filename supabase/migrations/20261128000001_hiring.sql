-- Hiring: openings, their application forms, applicants and what happened
-- to each one (lib/hiring, Manage > Hiring).
--
--   hiring_openings        one row per role you hire for (Assistant HR,
--                          Video Editor ...): on-site or remote, which
--                          position types it takes, open or closed, and
--                          the form being edited (draft_questions)
--   hiring_form_versions   a form as applicants answered it. Published
--                          versions are never changed: editing the form
--                          and publishing again makes a new version, so
--                          older applications keep the wording they saw.
--                          Imported sheets get a version of their own.
--   hiring_applications    one row per application: the standard fields
--                          as columns (to filter and compare across roles)
--                          and every answer as submitted (answers, keyed by
--                          question id)
--   hiring_activity        stage changes, ratings and notes, with who and
--                          when
--
-- Applicant data is personal data: nobody signed in can read these tables.
-- The server reads and writes them after checking the person is an owner or
-- admin (lib/supabase/require-admin.ts). CVs are rows in public.files with
-- owner_type 'application'.
-- Run after 20261127000001.

create table if not exists public.hiring_openings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null
    constraint hiring_openings_title_check check (char_length(title) between 1 and 120),
  -- The address on the careers site: careers.<domain>/<slug>.
  slug text not null
    constraint hiring_openings_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  work_type text not null default 'onsite'
    constraint hiring_openings_work_type_check check (work_type in ('onsite', 'remote')),
  -- Which position types it takes: full-time, internship, or both.
  position_types text[] not null default array['full_time']::text[]
    constraint hiring_openings_position_types_check check (
      cardinality(position_types) between 1 and 3
      and position_types <@ array['full_time', 'internship', 'part_time']::text[]
    ),
  status text not null default 'draft'
    constraint hiring_openings_status_check check (status in ('draft', 'open', 'paused', 'closed')),
  description text
    constraint hiring_openings_description_check check (description is null or char_length(description) <= 4000),
  closes_on date,
  -- The form as it is being edited; applicants see current_version_id.
  draft_questions jsonb not null default '[]'::jsonb
    constraint hiring_openings_draft_check check (jsonb_typeof(draft_questions) = 'array'),
  current_version_id uuid,
  -- What a strong applicant looks like, for AI scoring (later).
  ai_guide text
    constraint hiring_openings_ai_guide_check check (ai_guide is null or char_length(ai_guide) <= 4000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists hiring_openings_slug_key on public.hiring_openings (organization_id, slug);
create index if not exists hiring_openings_org_idx on public.hiring_openings (organization_id, status);

create table if not exists public.hiring_form_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  opening_id uuid not null references public.hiring_openings (id) on delete cascade,
  version integer not null constraint hiring_form_versions_version_check check (version >= 1),
  kind text not null default 'published'
    constraint hiring_form_versions_kind_check check (kind in ('published', 'import')),
  questions jsonb not null
    constraint hiring_form_versions_questions_check check (jsonb_typeof(questions) = 'array'),
  -- For an import: the file it came from.
  source_name text
    constraint hiring_form_versions_source_check check (source_name is null or char_length(source_name) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists hiring_form_versions_key on public.hiring_form_versions (opening_id, version);

alter table public.hiring_openings
  drop constraint if exists hiring_openings_current_version_fkey;
alter table public.hiring_openings
  add constraint hiring_openings_current_version_fkey
  foreign key (current_version_id) references public.hiring_form_versions (id) on delete set null;

create table if not exists public.hiring_applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  opening_id uuid not null references public.hiring_openings (id) on delete cascade,
  form_version_id uuid references public.hiring_form_versions (id) on delete set null,
  -- How it arrived, and its key there: no application is saved twice.
  source text not null default 'form'
    constraint hiring_applications_source_check check (source in ('form', 'import', 'n8n', 'manual')),
  source_ref text
    constraint hiring_applications_source_ref_check check (source_ref is null or char_length(source_ref) <= 200),
  stage text not null default 'applied'
    constraint hiring_applications_stage_check check (
      stage in ('applied', 'reviewed', 'shortlisted', 'second_priority', 'interviewed', 'hired', 'rejected')
    ),
  rating smallint constraint hiring_applications_rating_check check (rating is null or rating between 1 and 10),
  position_type text
    constraint hiring_applications_position_type_check check (position_type is null or position_type in ('full_time', 'internship', 'part_time')),
  -- Standard fields, the same on every form.
  full_name text not null
    constraint hiring_applications_name_check check (char_length(full_name) between 1 and 160),
  email text constraint hiring_applications_email_check check (email is null or char_length(email) <= 254),
  phone text constraint hiring_applications_phone_check check (phone is null or char_length(phone) <= 40),
  city text constraint hiring_applications_city_check check (city is null or char_length(city) <= 120),
  channel text constraint hiring_applications_channel_check check (channel is null or char_length(channel) <= 80),
  expected_salary numeric(12, 2) constraint hiring_applications_salary_check check (expected_salary is null or expected_salary >= 0),
  start_when text constraint hiring_applications_start_check check (start_when is null or char_length(start_when) <= 120),
  portfolio_url text constraint hiring_applications_portfolio_check check (portfolio_url is null or char_length(portfolio_url) <= 500),
  -- Every answer as submitted, keyed by question id.
  answers jsonb not null default '{}'::jsonb
    constraint hiring_applications_answers_check check (jsonb_typeof(answers) = 'object'),
  -- Must-have questions whose answer was not one of the accepted ones.
  must_have_failures text[] not null default '{}'::text[],
  ai_score smallint constraint hiring_applications_ai_score_check check (ai_score is null or ai_score between 0 and 100),
  ai_recommendation text
    constraint hiring_applications_ai_rec_check check (ai_recommendation is null or ai_recommendation in ('reject', 'review', 'interview')),
  ai_summary jsonb,
  -- A salted hash of the address it was sent from (public form only), for limits.
  ip_hash text constraint hiring_applications_ip_check check (ip_hash is null or char_length(ip_hash) <= 128),
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Not partial, so saves can skip duplicates with "on conflict do nothing"
-- (empty refs never clash: nulls are all different).
create unique index if not exists hiring_applications_source_key
  on public.hiring_applications (opening_id, source_ref);
create index if not exists hiring_applications_opening_idx
  on public.hiring_applications (opening_id, submitted_at desc);
create index if not exists hiring_applications_org_idx
  on public.hiring_applications (organization_id, submitted_at desc);
create index if not exists hiring_applications_email_idx
  on public.hiring_applications (organization_id, lower(email)) where email is not null;
create index if not exists hiring_applications_phone_idx
  on public.hiring_applications (organization_id, phone) where phone is not null;
create index if not exists hiring_applications_ip_idx
  on public.hiring_applications (ip_hash, created_at desc) where ip_hash is not null;

create table if not exists public.hiring_activity (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  application_id uuid not null references public.hiring_applications (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null
    constraint hiring_activity_kind_check check (kind in ('applied', 'imported', 'stage', 'rating', 'note')),
  from_stage text,
  to_stage text,
  body text constraint hiring_activity_body_check check (body is null or char_length(body) <= 4000),
  created_at timestamptz not null default now()
);

create index if not exists hiring_activity_application_idx
  on public.hiring_activity (application_id, created_at desc);

-- The public apply form in two steps. "start" checks the spam test and the
-- limits and hands out upload links; "finish" saves the application. A
-- draft ties the two together: one per attempt, used once, kept a day.
create table if not exists public.hiring_apply_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  opening_id uuid not null references public.hiring_openings (id) on delete cascade,
  form_version_id uuid not null references public.hiring_form_versions (id) on delete cascade,
  -- Which upload answers which file question: [{ "questionId": ..., "fileId": ... }].
  files jsonb not null default '[]'::jsonb
    constraint hiring_apply_drafts_files_check check (jsonb_typeof(files) = 'array'),
  ip_hash text not null constraint hiring_apply_drafts_ip_check check (char_length(ip_hash) <= 128),
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create index if not exists hiring_apply_drafts_ip_idx on public.hiring_apply_drafts (ip_hash, created_at desc);
create index if not exists hiring_apply_drafts_age_idx on public.hiring_apply_drafts (created_at);

alter table public.hiring_apply_drafts enable row level security;
revoke all on public.hiring_apply_drafts from anon, authenticated;

-- Row level security on with no policy: only the service role gets in.
alter table public.hiring_openings enable row level security;
alter table public.hiring_form_versions enable row level security;
alter table public.hiring_applications enable row level security;
alter table public.hiring_activity enable row level security;
revoke all on public.hiring_openings from anon, authenticated;
revoke all on public.hiring_form_versions from anon, authenticated;
revoke all on public.hiring_applications from anon, authenticated;
revoke all on public.hiring_activity from anon, authenticated;

-- Check: should return 5.
-- select count(*) from pg_tables where schemaname = 'public' and tablename like 'hiring\_%';
