-- Hiring: archive applicants without deleting them.
--
-- An archived application keeps everything (answers, files, notes, history)
-- but leaves the stage tabs and counts until it's brought back. Deleting is
-- still possible and still permanent.
-- Run after 20261128000003.

alter table public.hiring_applications
  add column if not exists archived_at timestamptz;
