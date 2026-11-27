-- Client crew (Nov 2026). The people on a client (until now "account
-- managers") are its crew. Each crew member has a role and two switches:
--   role      lead | member. Leads are the client's main people (shown first).
--   vault     opens the client's logins, Pricing and Internal notes.
--   invoices  sees and creates this client's invoices and its money.
-- Owners and admins have everything. Being on a crew is enough to see the
-- client, whatever the person-level "Clients" grant says. The person-level
-- grants stay for people who need every client (Clients: all; Finance: every
-- invoice).
--
-- The table keeps its name (client_managers) so nothing else has to move.

alter table public.client_managers
  add column if not exists role text not null default 'member',
  add column if not exists vault boolean not null default false,
  add column if not exists invoices boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_managers_role_check') then
    alter table public.client_managers add constraint client_managers_role_check check (role in ('lead', 'member'));
  end if;
end $$;

-- Today's account managers lose nothing: they become leads with the vault
-- (managers saw it before), and invoices if they had Finance.
update public.client_managers cm
set role = 'lead',
    vault = true,
    invoices = coalesce((select p.finance from public.profiles p where p.id = cm.profile_id), false)
where cm.role = 'member' and cm.vault = false and cm.invoices = false;

comment on table public.client_managers is
  'The crew of a client: any number of people, each lead or member, with per-person vault and invoices switches. Owners and admins have everything.';

-- Seeing a client: leaders, "all clients" people, and anyone on its crew.
create or replace function public.can_see_client(client uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((
    select
      me.role in ('owner', 'admin')
      or me.client_access = 'all'
      or exists (
        select 1 from public.client_managers cm
        where cm.client_id = c.id and cm.profile_id = me.id
      )
    from public.profiles me
    join public.clients c on c.id = can_see_client.client and c.organization_id = me.organization_id
    where me.id = public.current_profile_id()
      and me.is_active
      and me.archived_at is null
  ), false);
$$;

-- Billing a client: leaders, people with Finance (every invoice), and crew
-- members with the invoices switch.
create or replace function public.can_bill_client(client uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select public.can_see_client(can_bill_client.client) and (
    public.current_profile_finance()
    or exists (
      select 1 from public.client_managers cm
      where cm.client_id = can_bill_client.client and cm.profile_id = public.current_profile_id() and cm.invoices
    )
  );
$$;

drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated
  using (public.can_bill_client(client_id));

drop policy if exists invoice_items_select on public.invoice_items;
create policy invoice_items_select on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and public.can_bill_client(i.client_id)));

-- The vault: leaders, and crew members with the vault switch.
drop policy if exists client_vault_select on public.client_vault;
create policy client_vault_select on public.client_vault for select to authenticated using (
  exists (
    select 1 from public.profiles me
    where me.id = (select public.current_profile_id())
      and me.is_active and me.archived_at is null
      and me.organization_id = client_vault.organization_id
      and (
        me.role in ('owner', 'admin')
        or exists (select 1 from public.client_managers cm where cm.client_id = client_vault.client_id and cm.profile_id = me.id and cm.vault)
      )
  )
);
