-- Hiring: one form for several roles. The on-site form asks which role and
-- which position type, then shows that role's questions (like the Google
-- Form's sections). The role answered is kept as a column, so applicants
-- can be filtered by it, like the Role column in Notion.
-- Run after 20261128000001.

alter table public.hiring_applications
  add column if not exists applied_role text
    constraint hiring_applications_role_check check (applied_role is null or char_length(applied_role) <= 120);

create index if not exists hiring_applications_role_idx
  on public.hiring_applications (opening_id, applied_role);

-- Check: should return 1.
-- select count(*) from information_schema.columns where table_name = 'hiring_applications' and column_name = 'applied_role';
