-- Nightly safety copy (lib/storage/backup.ts): lets the server read any
-- table in the public schema as JSON, a slice at a time, in a stable order.
-- Service role only. Run after 20261124000001.

create or replace function public.backup_tables()
returns table (table_name text, approx_rows bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.relname::text, greatest(c.reltuples, 0)::bigint
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
  order by c.relname
$$;

create or replace function public.backup_rows(p_table text, p_offset integer, p_limit integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  -- Only real tables in the public schema; the name is never trusted as SQL.
  if not exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname = p_table
  ) then
    raise exception 'Unknown table';
  end if;
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select * from public.%I order by ctid offset %s limit %s) t',
    p_table,
    greatest(p_offset, 0),
    least(greatest(p_limit, 1), 5000)
  ) into result;
  return result;
end;
$$;

revoke all on function public.backup_tables() from public, anon, authenticated;
grant execute on function public.backup_tables() to service_role;
revoke all on function public.backup_rows(text, integer, integer) from public, anon, authenticated;
grant execute on function public.backup_rows(text, integer, integer) to service_role;

-- Check: should return 2.
-- select count(*) from pg_proc where proname in ('backup_tables', 'backup_rows');
