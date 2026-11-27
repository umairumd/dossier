-- Clients rebuild, part 2 of 2 (run 20261201000001 first).
--
-- Turns a client from ten text boxes into shared, structured knowledge the
-- whole crew works from (CLIENTS-PLAN in the vault):
--   1. client_events     the client's timeline: always recorded, never muted
--   2. client_notes      updates the crew posts (meeting notes, feedback ...)
--   3. client_rules      preferences and rules, by discipline, pinnable
--   4. client_contacts   the client's people
--   5. client_channels   social and web channels
--   6. client_brand      the brand kit, versioned
--   7. client_services   what we sell them; prices kept apart (billing only)
--   8. client_deliverable_plans  what each service produces, how often
--   9. tasks.client_id … deliverables are tasks attached to a client
--  10. client_managers.discipline, client_briefing_reads
--  11. backfill from activity_log and the old intake sections
--
-- Writes go through server actions (service role) after permission checks;
-- RLS here only decides reads, as everywhere else in Dossier.

-- PART 0: helpers ------------------------------------------------------------

-- The client's logins, Pricing and Internal notes: leaders and crew members
-- with the vault switch. Mirrors canOpenVault() in lib/clients/access.ts.
create or replace function public.can_open_client_vault(client uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select public.can_see_client(can_open_client_vault.client) and coalesce((
    select me.role in ('owner', 'admin')
      or exists (
        select 1 from public.client_managers cm
        where cm.client_id = can_open_client_vault.client and cm.profile_id = me.id and cm.vault
      )
    from public.profiles me
    where me.id = public.current_profile_id()
  ), false);
$$;
revoke all on function public.can_open_client_vault(uuid) from public;
grant execute on function public.can_open_client_vault(uuid) to authenticated;

-- Pricing and Internal sections were readable by the whole crew through the
-- API; the app already hid them. Now RLS agrees with the app.
drop policy if exists client_sections_select on public.client_sections;
create policy client_sections_select on public.client_sections for select to authenticated
  using (public.can_see_client(client_id) and (section not in ('pricing', 'internal') or public.can_open_client_vault(client_id)));
drop policy if exists client_section_versions_select on public.client_section_versions;
create policy client_section_versions_select on public.client_section_versions for select to authenticated
  using (public.can_see_client(client_id) and (section not in ('pricing', 'internal') or public.can_open_client_vault(client_id)));

-- PART 1: the timeline ---------------------------------------------------------

create table if not exists public.client_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  -- note.posted, client.created, crew.changed, invoice.paid … (lib/clients/events.ts)
  type text not null constraint client_events_type_check check (type ~ '^[a-z_]+\.[a-z_]+$'),
  kind text not null
    constraint client_events_kind_check check (kind in ('note', 'work', 'money', 'docs', 'brand', 'crew', 'client', 'system')),
  importance text not null default 'normal'
    constraint client_events_importance_check check (importance in ('milestone', 'normal', 'system')),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text,
  -- What the event is about (a note, an invoice, a task …), for links.
  entity_type text,
  entity_id uuid,
  -- Details: a diff, a number, a title. Never a secret.
  data jsonb not null default '{}'::jsonb,
  -- Vault reveals: only people with the vault switch see these.
  sensitive boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists client_events_client_idx on public.client_events (client_id, created_at desc, id desc);
create index if not exists client_events_org_idx on public.client_events (organization_id, created_at desc);
create index if not exists client_events_entity_idx on public.client_events (entity_type, entity_id) where entity_id is not null;

create table if not exists public.client_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  kind text not null default 'general'
    constraint client_notes_kind_check check (kind in ('general', 'meeting', 'feedback', 'strategy', 'branding', 'scope')),
  body text not null constraint client_notes_body_check check (char_length(btrim(body)) between 1 and 5000),
  mentions uuid[] not null default '{}',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index if not exists client_notes_client_idx on public.client_notes (client_id, created_at desc) where deleted_at is null;

-- PART 2: rules and preferences ---------------------------------------------------

create table if not exists public.client_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  body text not null constraint client_rules_body_check check (char_length(btrim(body)) between 1 and 500),
  discipline text not null default 'everyone'
    constraint client_rules_discipline_check check (discipline in ('everyone', 'design', 'social', 'dev', 'ads', 'content', 'account')),
  pinned boolean not null default false,
  source_note_id uuid references public.client_notes (id) on delete set null,
  position double precision not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists client_rules_client_idx on public.client_rules (client_id, position) where archived_at is null;

-- PART 3: contacts and channels -------------------------------------------------

create table if not exists public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null constraint client_contacts_name_check check (char_length(btrim(name)) between 1 and 120),
  role text constraint client_contacts_role_check check (role is null or char_length(role) <= 120),
  email text constraint client_contacts_email_check check (email is null or char_length(email) <= 200),
  phone text constraint client_contacts_phone_check check (phone is null or char_length(phone) <= 60),
  preferred_channel text
    constraint client_contacts_channel_check check (preferred_channel is null or preferred_channel in ('email', 'whatsapp', 'phone', 'other')),
  -- What they sign off: content, invoices, technical, strategy.
  approves text[] not null default '{}'
    constraint client_contacts_approves_check check (approves <@ array['content', 'invoices', 'technical', 'strategy']::text[]),
  notes text constraint client_contacts_notes_check check (notes is null or char_length(notes) <= 1000),
  is_primary boolean not null default false,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_contacts_client_idx on public.client_contacts (client_id, position);
create unique index if not exists client_contacts_one_primary on public.client_contacts (client_id) where is_primary;

create table if not exists public.client_channels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  platform text not null
    constraint client_channels_platform_check check (platform in ('instagram', 'facebook', 'linkedin', 'tiktok', 'youtube', 'x', 'pinterest', 'google_business', 'website', 'other')),
  handle text constraint client_channels_handle_check check (handle is null or char_length(handle) <= 120),
  url text constraint client_channels_url_check check (url is null or char_length(url) <= 500),
  cadence text constraint client_channels_cadence_check check (cadence is null or char_length(cadence) <= 120),
  notes text constraint client_channels_notes_check check (notes is null or char_length(notes) <= 1000),
  -- The login for it, by name only (the secret stays in the vault).
  vault_entry_id uuid references public.client_vault (id) on delete set null,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_channels_client_idx on public.client_channels (client_id, position);

-- PART 4: the brand kit ------------------------------------------------------------

create table if not exists public.client_brand (
  client_id uuid primary key references public.clients (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- { colors: [{hex,name,role}], fonts: [{name,usage,url}], voice: {summary,do[],dont[],notes},
  --   imagery, links: [{label,url}], assets: [{fileId,kind,label}] } — checked by lib/clients/brand.ts
  data jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.client_brand_versions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  version integer not null,
  data jsonb not null,
  saved_by uuid references public.profiles (id) on delete set null,
  saved_at timestamptz not null default now()
);
create index if not exists client_brand_versions_idx on public.client_brand_versions (client_id, version desc);

-- PART 5: services, prices and deliverable plans ------------------------------------

create table if not exists public.client_services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null constraint client_services_name_check check (char_length(btrim(name)) between 1 and 120),
  type text not null default 'other'
    constraint client_services_type_check check (type in ('social', 'ads', 'web', 'seo', 'content', 'design', 'video', 'strategy', 'other')),
  status text not null default 'active'
    constraint client_services_status_check check (status in ('planned', 'active', 'paused', 'ended')),
  starts_on date,
  ends_on date,
  lead_id uuid references public.profiles (id) on delete set null,
  notes text constraint client_services_notes_check check (notes is null or char_length(notes) <= 2000),
  position double precision not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_services_client_idx on public.client_services (client_id, position);

-- Money stays apart so RLS can keep it to people who bill the client.
create table if not exists public.client_service_prices (
  service_id uuid primary key references public.client_services (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  amount numeric(14,2) constraint client_service_prices_amount_check check (amount is null or amount >= 0),
  currency text constraint client_service_prices_currency_check check (currency is null or currency ~ '^[A-Z]{3}$'),
  cycle text not null default 'monthly'
    constraint client_service_prices_cycle_check check (cycle in ('monthly', 'quarterly', 'yearly', 'one_off', 'project')),
  -- The line printed on invoices ("Marketing - All Branches").
  invoice_label text constraint client_service_prices_label_check check (invoice_label is null or char_length(invoice_label) <= 200),
  updated_at timestamptz not null default now()
);

create table if not exists public.client_deliverable_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  service_id uuid not null references public.client_services (id) on delete cascade,
  title text not null constraint client_deliverable_plans_title_check check (char_length(btrim(title)) between 1 and 120),
  quantity integer not null default 1 constraint client_deliverable_plans_quantity_check check (quantity between 1 and 60),
  cadence text not null default 'monthly'
    constraint client_deliverable_plans_cadence_check check (cadence in ('weekly', 'monthly', 'one_off')),
  discipline text
    constraint client_deliverable_plans_discipline_check check (discipline is null or discipline in ('design', 'social', 'dev', 'ads', 'content', 'account')),
  channel_ids uuid[] not null default '{}',
  specs text constraint client_deliverable_plans_specs_check check (specs is null or char_length(specs) <= 1000),
  assignee_id uuid references public.profiles (id) on delete set null,
  active boolean not null default true,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_deliverable_plans_client_idx on public.client_deliverable_plans (client_id, position);
create index if not exists client_deliverable_plans_service_idx on public.client_deliverable_plans (service_id);

-- PART 6: deliverables are tasks ------------------------------------------------------

alter table public.tasks
  add column if not exists client_id uuid references public.clients (id) on delete cascade,
  add column if not exists service_id uuid references public.client_services (id) on delete set null,
  add column if not exists plan_id uuid references public.client_deliverable_plans (id) on delete set null,
  -- "2026-11" for monthly and weekly plans, "once" for one-off ones.
  add column if not exists period text,
  add column if not exists plan_seq integer,
  add column if not exists stage text,
  add column if not exists revisions integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_stage_check') then
    alter table public.tasks add constraint tasks_stage_check check (
      stage is null or stage in ('todo', 'in_progress', 'internal_review', 'client_review', 'changes', 'approved', 'delivered')
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tasks_period_check') then
    alter table public.tasks add constraint tasks_period_check check (period is null or period ~ '^(\d{4}-\d{2}|once)$');
  end if;
end $$;

create index if not exists tasks_client_period_idx on public.tasks (client_id, period) where client_id is not null and archived_at is null;
-- One task per plan slot, so making a month twice does nothing.
create unique index if not exists tasks_plan_slot_idx on public.tasks (plan_id, period, plan_seq) where plan_id is not null;

-- The client's crew sees the client's deliverables.
create or replace function public.can_read_task(task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
select coalesce((
    select
      me.role in ('owner', 'admin')
      or t.created_by = me.id
      or t.owner_id = me.id
      or exists (select 1 from public.task_helpers h where h.task_id = t.id and h.profile_id = me.id)
      or exists (select 1 from public.task_steps s where s.task_id = t.id and s.owner_id = me.id)
      or (t.department_id is not null and exists (
        select 1 from public.profile_departments pd
        where pd.profile_id = me.id and pd.department_id = t.department_id
      ))
      or (t.department_id is not null and exists (
        select 1 from public.department_managers dm
        where dm.department_id = t.department_id and dm.profile_id = me.id
      ))
      or (t.owner_id is not null and exists (
        select 1
        from public.profile_departments pd
        join public.department_managers dm on dm.department_id = pd.department_id
        where pd.profile_id = t.owner_id and dm.profile_id = me.id
      ))
      or (t.owner_id is not null and exists (
        select 1 from public.member_supervisors ms
        where ms.member_id = t.owner_id and ms.supervisor_id = me.id
      ))
      or (t.owner_id is null and exists (
        select 1 from public.task_audiences a
        where a.task_id = t.id
          and (
            (a.kind = 'department' and exists (
              select 1 from public.profile_departments pd
              where pd.profile_id = me.id and pd.department_id::text = a.value
            ))
            or (a.kind = 'designation' and lower(btrim(a.value)) = lower(btrim(me.designation)))
          )
      ))
      -- A client deliverable: whoever sees the client.
      or (t.client_id is not null and public.can_see_client(t.client_id))
    from public.profiles me
    join public.tasks t
      on t.id = can_read_task.task_id
     and t.organization_id = me.organization_id
    where me.id = public.current_profile_id()
  ), false);
$$;

-- PART 7: crew disciplines and briefing reads -------------------------------------------

alter table public.client_managers
  add column if not exists discipline text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_managers_discipline_check') then
    alter table public.client_managers add constraint client_managers_discipline_check
      check (discipline is null or discipline in ('design', 'social', 'dev', 'ads', 'content', 'account'));
  end if;
end $$;

-- When the brand kit or a pinned rule last changed: crew members confirm
-- they have read the briefing since.
alter table public.clients
  add column if not exists briefing_updated_at timestamptz;

create table if not exists public.client_briefing_reads (
  client_id uuid not null references public.clients (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (client_id, profile_id)
);

-- PART 8: row level security (reads only) ------------------------------------------

alter table public.client_events enable row level security;
alter table public.client_notes enable row level security;
alter table public.client_rules enable row level security;
alter table public.client_contacts enable row level security;
alter table public.client_channels enable row level security;
alter table public.client_brand enable row level security;
alter table public.client_brand_versions enable row level security;
alter table public.client_services enable row level security;
alter table public.client_service_prices enable row level security;
alter table public.client_deliverable_plans enable row level security;
alter table public.client_briefing_reads enable row level security;

drop policy if exists client_events_select on public.client_events;
create policy client_events_select on public.client_events for select to authenticated
  using (public.can_see_client(client_id) and (not sensitive or public.can_open_client_vault(client_id)));
drop policy if exists client_notes_select on public.client_notes;
create policy client_notes_select on public.client_notes for select to authenticated
  using (public.can_see_client(client_id) and deleted_at is null);
drop policy if exists client_rules_select on public.client_rules;
create policy client_rules_select on public.client_rules for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_contacts_select on public.client_contacts;
create policy client_contacts_select on public.client_contacts for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_channels_select on public.client_channels;
create policy client_channels_select on public.client_channels for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_brand_select on public.client_brand;
create policy client_brand_select on public.client_brand for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_brand_versions_select on public.client_brand_versions;
create policy client_brand_versions_select on public.client_brand_versions for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_services_select on public.client_services;
create policy client_services_select on public.client_services for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_service_prices_select on public.client_service_prices;
create policy client_service_prices_select on public.client_service_prices for select to authenticated
  using (public.can_bill_client(client_id));
drop policy if exists client_deliverable_plans_select on public.client_deliverable_plans;
create policy client_deliverable_plans_select on public.client_deliverable_plans for select to authenticated
  using (public.can_see_client(client_id));
drop policy if exists client_briefing_reads_select on public.client_briefing_reads;
create policy client_briefing_reads_select on public.client_briefing_reads for select to authenticated
  using (public.can_see_client(client_id));

-- PART 9: backfill -------------------------------------------------------------------

-- 9a. The timeline from what activity_log already holds about each client.
insert into public.client_events (organization_id, client_id, type, kind, importance, actor_id, actor_name, entity_type, entity_id, data, sensitive, created_at)
select
  c.organization_id,
  c.id,
  case
    when a.event_type::text = 'client_created' then 'client.created'
    when a.event_type::text = 'client_edited' and a.metadata ->> 'action' = 'crew_changed' then 'crew.changed'
    when a.event_type::text = 'client_edited' and a.metadata ? 'status' then 'client.status'
    when a.event_type::text = 'client_edited' then 'client.edited'
    when a.event_type::text = 'client_feedback_added' then 'feedback.added'
    when a.event_type::text = 'client_section_saved' then 'section.saved'
    when a.event_type::text = 'client_vault_revealed' then 'vault.revealed'
    when a.event_type::text = 'document_created' then 'document.created'
    when a.event_type::text = 'document_sent' then 'document.sent'
    when a.event_type::text = 'document_accepted' then 'document.accepted'
    when a.event_type::text = 'invoice_created' then 'invoice.created'
    when a.event_type::text = 'invoice_sent' then 'invoice.sent'
    when a.event_type::text = 'invoice_paid' then 'invoice.paid'
    else 'client.edited'
  end,
  case
    when a.event_type::text like 'invoice_%' then 'money'
    when a.event_type::text like 'document_%' then 'docs'
    when a.event_type::text = 'client_section_saved' then 'brand'
    when a.event_type::text = 'client_vault_revealed' then 'system'
    when a.event_type::text = 'client_edited' and a.metadata ->> 'action' = 'crew_changed' then 'crew'
    else 'client'
  end,
  case
    when a.event_type::text in ('client_created', 'document_accepted', 'invoice_paid') then 'milestone'
    when a.event_type::text = 'client_vault_revealed' then 'system'
    else 'normal'
  end,
  a.actor_id,
  a.actor_name,
  case when a.metadata ? 'invoiceId' then 'invoice' when a.metadata ? 'documentId' then 'document' else null end,
  case
    when (a.metadata ->> 'invoiceId') ~ '^[0-9a-f-]{36}$' then (a.metadata ->> 'invoiceId')::uuid
    when (a.metadata ->> 'documentId') ~ '^[0-9a-f-]{36}$' then (a.metadata ->> 'documentId')::uuid
    else null
  end,
  coalesce(a.metadata, '{}'::jsonb),
  a.event_type::text = 'client_vault_revealed',
  a.created_at
from public.activity_log a
join public.clients c on c.id = a.entity_id and c.organization_id = a.org_id
where a.entity_type = 'client'
  and not exists (select 1 from public.client_events e where e.client_id = c.id);

-- Clients without a "created" event (an owner had activity muted): one at creation time.
insert into public.client_events (organization_id, client_id, type, kind, importance, actor_id, data, created_at)
select c.organization_id, c.id, 'client.created', 'client', 'milestone', c.created_by,
       jsonb_build_object('status', c.status, 'currency', c.currency), c.created_at
from public.clients c
where not exists (select 1 from public.client_events e where e.client_id = c.id and e.type = 'client.created');

update public.client_events e
set actor_name = p.full_name
from public.profiles p
where e.actor_name is null and e.actor_id = p.id;

-- 9b. The primary contact from the client's own fields.
insert into public.client_contacts (organization_id, client_id, name, email, phone, is_primary, position)
select c.organization_id, c.id,
       left(coalesce(nullif(btrim(c.contact_name), ''), split_part(c.email, '@', 1)), 120),
       nullif(left(btrim(c.email), 200), ''), nullif(left(btrim(c.phone), 60), ''), true, 0
from public.clients c
where (nullif(btrim(c.contact_name), '') is not null or nullif(btrim(c.email), '') is not null)
  and not exists (select 1 from public.client_contacts x where x.client_id = c.id);

-- Other contacts: the Internal notes list, "Name — role — email" per line.
insert into public.client_contacts (organization_id, client_id, name, role, email, position)
select c.organization_id, c.id,
       left(btrim(split_part(l.line, '—', 1)), 120),
       nullif(left(btrim(split_part(l.line, '—', 2)), 120), ''),
       nullif(left(btrim(split_part(l.line, '—', 3)), 200), ''),
       l.ord
from public.client_sections s
join public.clients c on c.id = s.client_id
cross join lateral jsonb_array_elements_text(
  case when jsonb_typeof(s.content -> 'contacts') = 'array' then s.content -> 'contacts' else '[]'::jsonb end
) with ordinality as l(line, ord)
where s.section = 'internal' and btrim(split_part(l.line, '—', 1)) <> ''
  and not exists (
    select 1 from public.client_contacts x
    where x.client_id = c.id and lower(x.name) = lower(left(btrim(split_part(l.line, '—', 1)), 120))
  );
update public.client_sections set content = content - 'contacts' where section = 'internal' and content ? 'contacts';

-- 9c. Channels from the Social profiles section, and the website.
insert into public.client_channels (organization_id, client_id, platform, url, handle, position)
select c.organization_id, c.id, p.platform, left(btrim(s.content ->> p.key), 500),
       nullif(left(regexp_replace(regexp_replace(btrim(s.content ->> p.key), '/+$', ''), '^.*/', ''), 120), ''),
       p.ord
from public.client_sections s
join public.clients c on c.id = s.client_id
cross join (values ('instagram', 'instagram', 1), ('facebook', 'facebook', 2), ('linkedin', 'linkedin', 3),
                   ('tiktok', 'tiktok', 4), ('youtube', 'youtube', 5), ('other', 'other', 6)) as p(key, platform, ord)
where s.section = 'social' and nullif(btrim(s.content ->> p.key), '') is not null
  and not exists (select 1 from public.client_channels x where x.client_id = c.id and x.platform = p.platform);
insert into public.client_channels (organization_id, client_id, platform, url, position)
select c.organization_id, c.id, 'website', left(btrim(c.website), 500), 0
from public.clients c
where nullif(btrim(c.website), '') is not null
  and not exists (select 1 from public.client_channels x where x.client_id = c.id and x.platform = 'website');

-- 9d. The brand kit from Visual brand (and the voice from Business & brand).
insert into public.client_brand (client_id, organization_id, data, version)
select c.id, c.organization_id,
  jsonb_build_object(
    'colors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'hex', upper(substring(line from '#[0-9A-Fa-f]{6}')),
        'name', nullif(left(btrim(regexp_replace(regexp_replace(line, '#[0-9A-Fa-f]{6}', ''), '^[\s—–-]+', '')), 60), ''),
        'role', null))
      from jsonb_array_elements_text(case when jsonb_typeof(v.content -> 'colors') = 'array' then v.content -> 'colors' else '[]'::jsonb end) as line
      where line ~ '#[0-9A-Fa-f]{6}'), '[]'::jsonb),
    'fonts', coalesce((
      select jsonb_agg(jsonb_build_object('name', left(btrim(line), 80), 'usage', null, 'url', null))
      from jsonb_array_elements_text(case when jsonb_typeof(v.content -> 'fonts') = 'array' then v.content -> 'fonts' else '[]'::jsonb end) as line
      where btrim(line) <> ''), '[]'::jsonb),
    'voice', jsonb_build_object(
      'summary', nullif(left(btrim(b.content ->> 'tone'), 1000), ''),
      'do', '[]'::jsonb,
      'dont', '[]'::jsonb,
      'notes', nullif(left(btrim(v.content ->> 'dos_donts'), 2000), '')),
    'imagery', null,
    'links', case when nullif(btrim(v.content ->> 'assets_url'), '') is not null
      then jsonb_build_array(jsonb_build_object('label', 'Brand assets', 'url', left(btrim(v.content ->> 'assets_url'), 500)))
      else '[]'::jsonb end,
    'assets', '[]'::jsonb),
  1
from public.clients c
left join public.client_sections v on v.client_id = c.id and v.section = 'visual'
left join public.client_sections b on b.client_id = c.id and b.section = 'business'
where (v.id is not null or nullif(btrim(b.content ->> 'tone'), '') is not null)
  and not exists (select 1 from public.client_brand x where x.client_id = c.id);
update public.client_sections set content = content - 'tone' where section = 'business' and content ? 'tone';
delete from public.client_sections s where s.section = 'visual' and exists (select 1 from public.client_brand x where x.client_id = s.client_id);
delete from public.client_sections s where s.section = 'social' and exists (select 1 from public.client_channels x where x.client_id = s.client_id and x.platform <> 'website');

-- 9e. Services and deliverable plans from Services & engagement.
insert into public.client_services (organization_id, client_id, name, type, status, position)
select c.organization_id, c.id, left(btrim(l.line), 120), 'other', 'active', l.ord
from public.client_sections s
join public.clients c on c.id = s.client_id
cross join lateral jsonb_array_elements_text(
  case when jsonb_typeof(s.content -> 'services') = 'array' then s.content -> 'services' else '[]'::jsonb end
) with ordinality as l(line, ord)
where s.section = 'engagement' and btrim(l.line) <> ''
  and not exists (select 1 from public.client_services x where x.client_id = c.id);

insert into public.client_deliverable_plans (organization_id, client_id, service_id, title, quantity, cadence, position)
select c.organization_id, c.id,
  (select x.id from public.client_services x where x.client_id = c.id order by x.position limit 1),
  left(btrim(regexp_replace(l.line, '^\s*\d+\s*', '')), 120),
  least(60, greatest(1, coalesce(nullif(substring(l.line from '^\s*(\d+)'), '')::int, 1))),
  'monthly', l.ord
from public.client_sections s
join public.clients c on c.id = s.client_id
cross join lateral jsonb_array_elements_text(
  case when jsonb_typeof(s.content -> 'deliverables') = 'array' then s.content -> 'deliverables' else '[]'::jsonb end
) with ordinality as l(line, ord)
where s.section = 'engagement' and btrim(regexp_replace(l.line, '^\s*\d+\s*', '')) <> ''
  and exists (select 1 from public.client_services x where x.client_id = c.id)
  and not exists (select 1 from public.client_deliverable_plans x where x.client_id = c.id);
update public.client_sections set content = content - 'services' - 'deliverables'
where section = 'engagement' and (content ? 'services' or content ? 'deliverables');

-- 9f. Crew disciplines from job titles where obvious; the rest is set in the Crew dialog.
update public.client_managers cm
set discipline = case
  when p.designation ~* 'design' then 'design'
  when p.designation ~* 'social|community' then 'social'
  when p.designation ~* 'develop|engineer' then 'dev'
  when p.designation ~* 'media buy|performance|ads' then 'ads'
  when p.designation ~* 'content|writer|copy' then 'content'
  when p.designation ~* 'manager|account|project' then 'account'
  else null
end
from public.profiles p
where p.id = cm.profile_id and cm.discipline is null;

update public.clients set briefing_updated_at = coalesce(briefing_updated_at, updated_at, now());
