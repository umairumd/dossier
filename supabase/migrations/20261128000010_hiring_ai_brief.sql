-- Hiring: each role's evaluation brief for the AI review.
--
-- ai_brief: { level, summary, mustHaves[], niceToHaves[], redFlags[],
-- goodSigns, budget } (lib/ai/role-brief.ts), generated from the role, its
-- JD and SOPs, then edited by a person. ai_doc_ids: the Handbook documents
-- (JD, SOPs) it was written from. Reviews save which brief they used, so an
-- older review can be told apart after the brief changes.
-- Run after 20261128000009.

alter table public.hiring_openings
  add column if not exists ai_brief jsonb
    constraint hiring_openings_ai_brief_check check (ai_brief is null or jsonb_typeof(ai_brief) = 'object'),
  add column if not exists ai_brief_updated_at timestamptz,
  add column if not exists ai_brief_updated_by uuid references public.profiles (id) on delete set null,
  add column if not exists ai_doc_ids uuid[] not null default '{}'::uuid[]
    constraint hiring_openings_ai_doc_ids_check check (cardinality(ai_doc_ids) <= 8);
