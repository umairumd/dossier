-- Clients inside Dossier: the agency's client records (intake sections,
-- files, feedback, a vault), invoices and documents (proposals and
-- agreements). Replaces the separate AgencyOS app.
--
-- Access is a grant on the person, not a role (see profiles.client_access):
--   none      — the Clients group is not there
--   assigned  — the clients they are an account manager of (client_managers)
--   all       — every client
-- Owners and admins see everything. profiles.finance opens invoices and
-- amounts; profiles.documents lets someone draft proposals and agreements.
--
-- Reads go through the signed-in person's client (RLS below); writes go
-- through server actions that check the same rules in code, so there are
-- no insert/update/delete policies for authenticated users on purpose.

-- PART 1: grants on the person

alter table public.profiles
  add column if not exists client_access text not null default 'none'
    constraint profiles_client_access_check check (client_access in ('none', 'assigned', 'all')),
  add column if not exists finance boolean not null default false,
  add column if not exists documents boolean not null default false;

comment on column public.profiles.client_access is 'Which clients a member sees: none, assigned (account manager of), all. Owners and admins see all regardless.';
comment on column public.profiles.finance is 'May see amounts and bank details and issue invoices. Owners and admins always.';
comment on column public.profiles.documents is 'May draft proposals and agreements. Owners and admins always.';

-- PART 2: clients

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null constraint clients_name_check check (char_length(btrim(name)) between 1 and 120),
  status text not null default 'prospect'
    constraint clients_status_check check (status in ('prospect', 'active', 'paused', 'archived')),
  contact_name text,
  email text,
  phone text,
  website text,
  location text,
  currency text not null default 'PKR' constraint clients_currency_check check (currency ~ '^[A-Z]{3}$'),
  services text[] not null default '{}',
  summary text,
  health_score smallint,
  health_status text constraint clients_health_status_check check (health_status in ('healthy', 'watch', 'at_risk')),
  health_updated_at timestamptz,
  started_on date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists clients_org_status_idx on public.clients (organization_id, status);

create table if not exists public.client_managers (
  client_id uuid not null references public.clients (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, profile_id)
);
create index if not exists client_managers_profile_idx on public.client_managers (profile_id);

comment on table public.client_managers is 'Account managers of a client: any number. Being one is what "assigned clients" means.';

create table if not exists public.client_sections (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  section text not null constraint client_sections_section_check check (char_length(section) between 1 and 60),
  content jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (client_id, section)
);

create table if not exists public.client_section_versions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  section text not null,
  version integer not null,
  content jsonb not null,
  saved_by uuid references public.profiles (id) on delete set null,
  saved_at timestamptz not null default now()
);
create index if not exists client_section_versions_idx on public.client_section_versions (client_id, section, version desc);

-- PART 3: feedback and health

create table if not exists public.client_feedback_templates (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  questions jsonb not null default '[]'::jsonb,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.client_feedback (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  entry_date date not null default current_date,
  scores jsonb not null default '{}'::jsonb,
  notes text,
  author_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_feedback_client_idx on public.client_feedback (client_id, entry_date desc);

-- PART 4: the vault (secrets encrypted in the app with VAULT_KEY; the
-- database only ever holds ciphertext)

create table if not exists public.client_vault (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  label text not null constraint client_vault_label_check check (char_length(btrim(label)) between 1 and 120),
  username text,
  secret_enc text not null,
  url text,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_vault_client_idx on public.client_vault (client_id);

-- PART 5: invoices

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  number text not null,
  currency text not null constraint invoices_currency_check check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft'
    constraint invoices_status_check check (status in ('draft', 'sent', 'paid', 'void')),
  issue_date date not null default current_date,
  due_date date,
  subtotal numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  notes text,
  bank_account_id text,
  public_token text not null unique default encode(gen_random_bytes(24), 'hex'),
  sent_at timestamptz,
  send_count int not null default 0,
  paid_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, number)
);
create index if not exists invoices_client_idx on public.invoices (client_id, issue_date desc);
create index if not exists invoices_org_status_idx on public.invoices (organization_id, status);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  position integer not null default 0,
  description text not null,
  quantity numeric(10,2) not null default 1,
  unit_price numeric(14,2) not null default 0,
  amount numeric(14,2) not null default 0
);
create index if not exists invoice_items_invoice_idx on public.invoice_items (invoice_id, position);

-- Business profile and bank accounts for invoices live on the singleton.
alter table public.organization_settings
  add column if not exists billing jsonb not null default '{}'::jsonb;
comment on column public.organization_settings.billing is 'Invoice settings: business name and address, tax id, terms, bank accounts per currency. Read by finance people through the server.';

-- PART 6: documents (proposals and agreements)

create table if not exists public.client_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null constraint client_documents_kind_check check (kind in ('proposal', 'agreement')),
  title text not null constraint client_documents_title_check check (char_length(btrim(title)) between 1 and 160),
  status text not null default 'draft'
    constraint client_documents_status_check check (status in ('draft', 'sent', 'accepted', 'declined', 'archived')),
  blocks jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  from_document_id uuid references public.client_documents (id) on delete set null,
  public_token text not null unique default encode(gen_random_bytes(24), 'hex'),
  sent_at timestamptz,
  send_count int not null default 0,
  accepted_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_documents_client_idx on public.client_documents (client_id, updated_at desc);

create table if not exists public.client_document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.client_documents (id) on delete cascade,
  version integer not null,
  title text not null,
  blocks jsonb not null,
  saved_by uuid references public.profiles (id) on delete set null,
  saved_at timestamptz not null default now()
);
create index if not exists client_document_versions_idx on public.client_document_versions (document_id, version desc);

-- PART 7: who may see what

create or replace function public.can_see_client(client uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select
      me.role in ('owner', 'admin')
      or me.client_access = 'all'
      or (me.client_access = 'assigned' and exists (
        select 1 from public.client_managers cm
        where cm.client_id = c.id and cm.profile_id = me.id
      ))
    from public.profiles me
    join public.clients c on c.id = can_see_client.client and c.organization_id = me.organization_id
    where me.id = (select auth.uid())
      and me.is_active
      and me.archived_at is null
  ), false);
$$;

revoke all on function public.can_see_client(uuid) from public;
grant execute on function public.can_see_client(uuid) to authenticated;

create or replace function public.current_profile_finance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select me.role in ('owner', 'admin') or me.finance
    from public.profiles me
    where me.id = (select auth.uid()) and me.is_active and me.archived_at is null
  ), false);
$$;

revoke all on function public.current_profile_finance() from public;
grant execute on function public.current_profile_finance() to authenticated;

alter table public.clients enable row level security;
alter table public.client_managers enable row level security;
alter table public.client_sections enable row level security;
alter table public.client_section_versions enable row level security;
alter table public.client_feedback_templates enable row level security;
alter table public.client_feedback enable row level security;
alter table public.client_vault enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.client_documents enable row level security;
alter table public.client_document_versions enable row level security;

create policy clients_select on public.clients for select to authenticated
  using (public.can_see_client(id));
create policy client_managers_select on public.client_managers for select to authenticated
  using (public.can_see_client(client_id));
create policy client_sections_select on public.client_sections for select to authenticated
  using (public.can_see_client(client_id));
create policy client_section_versions_select on public.client_section_versions for select to authenticated
  using (public.can_see_client(client_id));
create policy client_feedback_templates_select on public.client_feedback_templates for select to authenticated
  using (organization_id = (select p.organization_id from public.profiles p where p.id = (select auth.uid())));
create policy client_feedback_select on public.client_feedback for select to authenticated
  using (public.can_see_client(client_id));
-- The vault: owners, admins and the client's own account managers. "All clients" is not enough.
create policy client_vault_select on public.client_vault for select to authenticated
  using (
    exists (
      select 1 from public.profiles me
      where me.id = (select auth.uid()) and me.is_active and me.archived_at is null
        and me.organization_id = client_vault.organization_id
        and (
          me.role in ('owner', 'admin')
          or exists (select 1 from public.client_managers cm where cm.client_id = client_vault.client_id and cm.profile_id = me.id)
        )
    )
  );
create policy invoices_select on public.invoices for select to authenticated
  using (public.can_see_client(client_id) and public.current_profile_finance());
create policy invoice_items_select on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and public.can_see_client(i.client_id) and public.current_profile_finance()));
create policy client_documents_select on public.client_documents for select to authenticated
  using (public.can_see_client(client_id));
create policy client_document_versions_select on public.client_document_versions for select to authenticated
  using (exists (select 1 from public.client_documents d where d.id = client_document_versions.document_id and public.can_see_client(d.client_id)));

-- PART 8: activity and notifications

alter type public.activity_event_type add value if not exists 'client_created';
alter type public.activity_event_type add value if not exists 'client_edited';
alter type public.activity_event_type add value if not exists 'client_section_saved';
alter type public.activity_event_type add value if not exists 'client_feedback_added';
alter type public.activity_event_type add value if not exists 'client_vault_revealed';
alter type public.activity_event_type add value if not exists 'invoice_created';
alter type public.activity_event_type add value if not exists 'invoice_sent';
alter type public.activity_event_type add value if not exists 'invoice_paid';
alter type public.activity_event_type add value if not exists 'document_created';
alter type public.activity_event_type add value if not exists 'document_sent';
alter type public.activity_event_type add value if not exists 'document_accepted';
alter type public.notification_type add value if not exists 'client_assigned';
