-- Hiring: the text of each applicant's CV, read once by the CV reader
-- (RESUME_PARSER_URL) and kept for the AI review and for people to see.
--
-- cv_status:
--   ok          read; the text is in cv_text
--   empty       the reader returned no text (a blank or picture-only file it couldn't read)
--   failed      the reader or the file couldn't be reached; try again
--   unreadable  the file can't be fetched (a Drive link that isn't shared publicly, an unsupported link)
-- Null: not read yet. Goes with the application when it is deleted.
-- Run after 20261128000008.

alter table public.hiring_applications
  add column if not exists cv_text text
    constraint hiring_applications_cv_text_check check (cv_text is null or char_length(cv_text) <= 40000),
  add column if not exists cv_status text
    constraint hiring_applications_cv_status_check check (cv_status is null or cv_status in ('ok', 'empty', 'failed', 'unreadable')),
  add column if not exists cv_error text
    constraint hiring_applications_cv_error_check check (cv_error is null or char_length(cv_error) <= 300),
  add column if not exists cv_read_at timestamptz;
