-- Files page: the numbers behind "Free up space".
--
--   storage_cleanup_preview  how many files, and how much room, a clean-up
--                            rule would remove (older than a date, at least
--                            a size, leaving some kinds alone)
--   storage_by_month         what each month's uploads are using
--
-- Both are for the server only. Run after 20261123000002.

create or replace function public.storage_cleanup_preview(
  p_organization_id uuid,
  p_before timestamptz,
  p_min_bytes bigint,
  p_skip_types text[]
)
returns table (file_count bigint, total_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::bigint, coalesce(sum(f.size_bytes), 0)::bigint
  from public.files f
  where f.organization_id = p_organization_id
    and f.status <> 'deleting'
    and (p_before is null or f.created_at < p_before)
    and f.size_bytes >= coalesce(p_min_bytes, 0)
    and not (f.owner_type = any (coalesce(p_skip_types, '{}'::text[])))
$$;

create or replace function public.storage_by_month(p_organization_id uuid)
returns table (month text, file_count bigint, total_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select to_char(date_trunc('month', f.created_at at time zone 'UTC'), 'YYYY-MM'),
         count(*)::bigint,
         coalesce(sum(f.size_bytes), 0)::bigint
  from public.files f
  where f.organization_id = p_organization_id
    and f.status <> 'deleting'
  group by 1
  order by 1 desc
  limit 36
$$;

revoke all on function public.storage_cleanup_preview(uuid, timestamptz, bigint, text[]) from public, anon, authenticated;
grant execute on function public.storage_cleanup_preview(uuid, timestamptz, bigint, text[]) to service_role;
revoke all on function public.storage_by_month(uuid) from public, anon, authenticated;
grant execute on function public.storage_by_month(uuid) to service_role;

-- Check: should return 2.
-- select count(*) from pg_proc where proname in ('storage_cleanup_preview', 'storage_by_month');
