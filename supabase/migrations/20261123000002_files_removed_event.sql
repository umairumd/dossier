-- Activity gets one more kind of entry: an owner or admin removed files on
-- the Files page. Not in any manager or member policy, so only owners and
-- admins see it.
-- Run after 20261123000001. Until it is run, removing files still works; it
-- is just not written to Activity.

ALTER TYPE public.activity_event_type ADD VALUE IF NOT EXISTS 'files_removed';

-- Check: should return 1.
-- select count(*) from pg_enum e join pg_type t on t.oid = e.enumtypid
-- where t.typname = 'activity_event_type' and e.enumlabel = 'files_removed';
