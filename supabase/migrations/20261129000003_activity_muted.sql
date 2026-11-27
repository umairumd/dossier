-- Testing mode (Nov 2026): an owner can switch off the recording of their
-- own actions in the activity log while trying things out, so test clicks
-- don't show up as real activity for the team. Off by default; the switch
-- is on Settings and a pill in the top bar says when it is on.
alter table public.profiles add column if not exists activity_muted boolean not null default false;
