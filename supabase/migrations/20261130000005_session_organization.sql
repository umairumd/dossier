-- Which organization a request acts in, per browser session (Nov 2026).
--
-- Before: only the account-wide "active_org" claim in app_metadata. It
-- reaches a session only when its token is refreshed, so a switch failed
-- whenever a refresh could not happen, and switching on one device moved
-- every other device too within the hour.
--
-- Now the app sends the session's choice on every request as the
-- x-dossier-org header (from an httpOnly cookie; lib/supabase/server.ts).
-- It is a preference, never a grant: the function only ever picks among the
-- caller's own memberships, so a forged header gets nothing it could not
-- already switch to. Order: the header, then the account's last-used
-- organization (the claim), then the first organization joined.

create or replace function public.current_organization_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select p.organization_id
  from public.profiles p
  where p.user_id = auth.uid()
    and p.organization_id is not null
    and p.archived_at is null
  order by
    (p.organization_id::text = nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-dossier-org', '')) desc nulls last,
    (p.organization_id::text = nullif(auth.jwt() -> 'app_metadata' ->> 'active_org', '')) desc nulls last,
    p.created_at asc
  limit 1;
$$;

-- Check: signed in as yourself in the SQL editor there is no request, so this
-- falls back to the claim; it must not error.
-- select public.current_organization_id();
