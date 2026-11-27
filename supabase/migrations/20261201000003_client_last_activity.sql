-- Clients rebuild, part 3: when something last happened on each client,
-- kept on the client row so the client list doesn't read the timeline
-- (one indexed column instead of scanning events, at any number of clients).
-- Written by recordClientEvent() in lib/clients/events.ts.

alter table public.clients
  add column if not exists last_activity_at timestamptz;

update public.clients c
set last_activity_at = e.latest
from (
  select client_id, max(created_at) as latest
  from public.client_events
  where importance <> 'system'
  group by client_id
) e
where e.client_id = c.id
  and (c.last_activity_at is null or c.last_activity_at < e.latest);

create index if not exists clients_org_last_activity_idx on public.clients (organization_id, last_activity_at desc nulls last);
