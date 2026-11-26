-- 20261128000012 dropped organization_settings.handbook_launched_at, but
-- can_read_handbook_doc (used by the handbook_docs RLS policy) still read it,
-- so every handbook query failed at run time ("Failed to load the
-- handbook."). Same function without the launch clause: the handbook is
-- open to everyone its audiences name.

create or replace function public.can_read_handbook_doc(doc_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select
      case
        when me.role in ('owner', 'admin') then true
        when d.version = 0 or d.archived_at is not null then false
        when exists (
          select 1 from public.handbook_doc_audiences a where a.doc_id = d.id
        ) then public.audience_matches(
          (
            select jsonb_agg(jsonb_build_object('kind', a.kind, 'value', a.value))
            from public.handbook_doc_audiences a
            where a.doc_id = d.id
          ),
          me.id
        )
        else (
          -- A job description with no audience: people with that designation.
          d.kind = 'jd'
          and btrim(d.jd_designation) <> ''
          and lower(btrim(d.jd_designation)) = lower(btrim(me.designation))
        )
      end
    from public.profiles me
    join public.handbook_docs d
      on d.id = can_read_handbook_doc.doc_id
     and d.organization_id = me.organization_id
    where me.id = (select auth.uid())
  ), false);
$$;

comment on function public.can_read_handbook_doc(uuid) is
  'Whether the signed-in person may read this handbook document: owners and admins always; others when it is published, not archived, and its audience names them (or, for a job description with no audience, their designation matches).';
