-- The handbook launched for everyone; the launch switch is gone from the app.
alter table public.organization_settings drop column if exists handbook_launched_at;
