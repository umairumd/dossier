-- Report templates, three additions:
--
-- 1. purpose: what a question is for ("work done", "blocker" ...). Weekly
--    and monthly AI summaries use it to place each answer, and "private"
--    keeps a question's answers out of them altogether.
-- 2. A "files" question type: attachments on a daily report (lib/storage).
-- 3. daily_reports.field_snapshot: each report keeps the questions as they
--    were when it was written (label, type, unit, purpose). Editing or
--    removing a question later no longer changes how old reports read.
--    Existing reports are filled in from their template as it is today.
--
-- Run after 20261124000002.

alter table public.template_fields
  add column if not exists purpose text
    constraint template_fields_purpose_check
    check (purpose is null or purpose in ('done', 'plan', 'blocker', 'metric', 'note', 'private'));

comment on column public.template_fields.purpose is
  'What the question is for: done, plan, blocker, metric, note, or private (never sent to AI summaries). Null: worked out from the question.';

alter table public.template_fields drop constraint if exists template_fields_field_type_check;
alter table public.template_fields
  add constraint template_fields_field_type_check
  check (field_type in ('textarea', 'text', 'number', 'select', 'checkbox', 'url', 'files'));

alter table public.daily_reports
  add column if not exists field_snapshot jsonb;

comment on column public.daily_reports.field_snapshot is
  'The template''s questions when the report was written: key -> { label, type, unit, purpose }.';

update public.daily_reports d
set field_snapshot = s.snapshot
from (
  select f.template_id,
         jsonb_object_agg(
           f.key,
           jsonb_build_object('label', f.label, 'type', f.field_type, 'unit', f.unit, 'purpose', f.purpose)
         ) as snapshot
  from public.template_fields f
  group by f.template_id
) s
where d.template_id = s.template_id
  and d.field_snapshot is null;

-- Check: should return 2.
-- select count(*) from information_schema.columns
-- where table_schema = 'public'
--   and ((table_name = 'template_fields' and column_name = 'purpose')
--     or (table_name = 'daily_reports' and column_name = 'field_snapshot'));
