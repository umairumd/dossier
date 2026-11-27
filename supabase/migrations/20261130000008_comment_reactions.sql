-- Thumbs up on report comments (Nov 2026). One per person per comment; not
-- on your own. Read and written only by server actions
-- (lib/actions/report-reactions.ts), which first read the comment with the
-- caller's own token, so report_comments' policies decide who may see and
-- react. No API access to this table at all.
create table if not exists public.report_comment_reactions (
  comment_id uuid not null references public.report_comments (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, profile_id)
);
create index if not exists report_comment_reactions_profile_idx on public.report_comment_reactions (profile_id);

alter table public.report_comment_reactions enable row level security;
revoke all on public.report_comment_reactions from anon, authenticated;
