-- Hiring: the careers site's look and words, set from Dossier, and where
-- each application came from.
--
-- hiring_site holds one row per organization: brand colours, fonts, the
-- home page's headline and "why work with us", footer links. The careers
-- site reads it through the signed public API, so it changes without a
-- redeploy. Applications gain campaign (from ?campaign= on the link).
-- Run after 20261128000007.

create table if not exists public.hiring_site (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb
    constraint hiring_site_settings_check check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

alter table public.hiring_site enable row level security;
revoke all on public.hiring_site from anon, authenticated;

alter table public.hiring_applications
  add column if not exists campaign text
    constraint hiring_applications_campaign_check check (campaign is null or char_length(campaign) <= 60);

create index if not exists hiring_applications_campaign_idx
  on public.hiring_applications (organization_id, campaign) where campaign is not null;
