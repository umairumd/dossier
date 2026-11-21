-- Hiring: star applicants worth a second look.
--
-- One star per applicant, shared by every admin, so a shortlist-in-progress
-- is visible to the whole hiring team. Who starred it is kept for the hover.
-- Run after 20261128000005.

alter table public.hiring_applications
  add column if not exists starred_at timestamptz,
  add column if not exists starred_by uuid references public.profiles (id) on delete set null;
