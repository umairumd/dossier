-- Hiring: one shared notepad per applicant.
--
-- What admins type about an applicant stays in one place and is saved as
-- they type. The history (stage changes, imports) stays in hiring_activity.
-- Run after 20261128000004.

alter table public.hiring_applications
  add column if not exists notes text
    constraint hiring_applications_notes_check check (notes is null or char_length(notes) <= 20000),
  add column if not exists notes_updated_at timestamptz,
  add column if not exists notes_updated_by uuid references public.profiles (id) on delete set null;
