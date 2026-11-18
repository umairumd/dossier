-- Files: the record behind every attachment (lib/storage).
--
-- The file itself lives in a private Cloudflare R2 bucket. This table says
-- what each object is: who uploaded it, what it belongs to (a task, a
-- report, an announcement ...), how big it is, and where it is in its life:
--
--   pending   an upload link was issued; the file may not have arrived
--   uploaded  the file arrived and was checked, but is not attached yet
--   attached  it belongs to something and is kept as long as that is
--   deleting  it should be gone; the nightly job removes the object
--
-- Nothing is attached to anything yet: this is the base. Each feature that
-- takes attachments registers itself in lib/storage/owners.ts, which is also
-- where "who may add" and "who may open" are decided. That is why nobody
-- signed in can read this table directly: the server answers for it.
--
-- owner_type is free text on purpose, so a new kind of attachment does not
-- need a migration.
-- Run after 20261122000001.

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Kept when the person is deleted: the file stays with what it belongs to.
  uploaded_by uuid references public.profiles (id) on delete set null,
  owner_type text not null
    constraint files_owner_type_check check (char_length(owner_type) between 1 and 40),
  -- Null while the thing it will belong to does not exist yet (a comment
  -- being written).
  owner_id uuid,
  -- Where the object is in the bucket.
  object_key text not null
    constraint files_object_key_check check (char_length(object_key) between 1 and 500),
  name text not null
    constraint files_name_check check (char_length(name) between 1 and 200),
  content_type text not null
    constraint files_content_type_check check (char_length(content_type) between 1 and 120),
  size_bytes bigint not null
    constraint files_size_check check (size_bytes >= 0),
  status text not null default 'pending'
    constraint files_status_check check (status in ('pending', 'uploaded', 'attached', 'deleting')),
  created_at timestamptz not null default now(),
  attached_at timestamptz
);

comment on table public.files is
  'One row per file in the R2 bucket: what it is, who uploaded it, what it belongs to and where it is in its life.';

create unique index if not exists files_object_key_key on public.files (object_key);
create index if not exists files_owner_idx on public.files (owner_type, owner_id) where owner_id is not null;
create index if not exists files_org_idx on public.files (organization_id, status);
-- The nightly clean-up looks for old rows that never got attached.
create index if not exists files_stale_idx on public.files (status, created_at) where status <> 'attached';
create index if not exists files_uploader_idx on public.files (uploaded_by, created_at desc) where uploaded_by is not null;

-- Row level security on with no policy: only the service role gets in.
alter table public.files enable row level security;
revoke all on public.files from anon, authenticated;

-- How much an organization is storing, for the limit and the usage display.
create or replace function public.storage_used_bytes(p_organization_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(f.size_bytes), 0)::bigint
  from public.files f
  where f.organization_id = p_organization_id
    and f.status <> 'deleting'
$$;

revoke all on function public.storage_used_bytes(uuid) from public, anon, authenticated;
grant execute on function public.storage_used_bytes(uuid) to service_role;

-- Check: should return 1.
-- select count(*) from pg_tables where schemaname = 'public' and tablename = 'files';
