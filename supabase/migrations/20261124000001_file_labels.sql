-- Files can carry a short label saying what kind of document they are
-- ("Contract", "ID"). Used by staff documents, which only owners and admins
-- can add, open or remove (lib/storage/owners.ts).
-- Run after 20261123000003.

alter table public.files
  add column if not exists label text
    constraint files_label_check check (label is null or char_length(label) between 1 and 60);

-- Check: should return 1.
-- select count(*) from information_schema.columns
-- where table_schema = 'public' and table_name = 'files' and column_name = 'label';
