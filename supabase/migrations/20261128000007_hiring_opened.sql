-- Hiring: know which applicants nobody has looked at yet.
--
-- Set the first time any admin opens the applicant (full page or quick
-- view). The list shows a dot until then.
-- Run after 20261128000006.

alter table public.hiring_applications
  add column if not exists opened_at timestamptz,
  add column if not exists opened_by uuid references public.profiles (id) on delete set null;
