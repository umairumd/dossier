-- Pictures get a small preview (about 400 px, a few KB) stored beside them
-- in the bucket at upload, so lists and the file viewer can show something
-- at once while the full picture loads. This records which files have one;
-- pictures uploaded before this show without a preview.
-- Run after 20261125000001.

alter table public.files
  add column if not exists has_preview boolean not null default false;

-- Check: should return 1.
-- select count(*) from information_schema.columns
-- where table_schema = 'public' and table_name = 'files' and column_name = 'has_preview';
