-- Invoice template (Inoma's design, lib/exports/clients/invoice-template.tsx),
-- plus the column protection 20261129000002 meant to give.

-- 1. A billing period on the invoice: "November 2026", "Q4 2026". Printed
--    under the date.
alter table public.invoices
  add column if not exists period text
    constraint invoices_period_check check (period is null or char_length(period) <= 60);

-- 2. The organization's logo for invoices, proposals and agreements: a PNG
--    or JPEG as a data: URI, at most about 500 KB of image.
alter table public.organization_settings
  add column if not exists logo text
    constraint organization_settings_logo_check check (
      logo is null or (logo ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' and char_length(logo) <= 700000)
    );

-- 3. Fix: 20261129000002 revoked single columns (the vault's ciphertext, the
--    public tokens), but Postgres ignores a column revoke while the role still
--    holds SELECT on the whole table, which Supabase grants by default. So the
--    table-wide SELECT goes, and only the columns that may be read come back.
--    Every read in the app uses the service role, which is unaffected.
revoke select on public.client_vault from anon, authenticated;

revoke select on public.invoices from anon, authenticated;
grant select (
  id, organization_id, client_id, number, currency, status, issue_date, due_date, period,
  subtotal, discount_amount, tax_rate, tax_amount, total, notes, bank_account_id,
  sent_at, send_count, paid_at, created_by, created_at, updated_at
) on public.invoices to authenticated;

revoke select on public.client_documents from anon, authenticated;
grant select (
  id, organization_id, client_id, kind, title, status, blocks, version, from_document_id,
  sent_at, send_count, accepted_at, created_by, created_at, updated_at
) on public.client_documents to authenticated;

-- Check (should list no secret_enc and no public_token for authenticated):
-- select table_name, column_name from information_schema.column_privileges
-- where grantee = 'authenticated' and table_name in ('client_vault', 'invoices', 'client_documents')
--   and column_name in ('secret_enc', 'public_token');
