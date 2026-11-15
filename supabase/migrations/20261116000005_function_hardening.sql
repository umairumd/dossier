-- Two small function fixes from the security review.
--
-- 1. audience_rule_matches() and audience_matches() take any person's id and
--    run with the owner's rights, so any signed-in user could call them
--    through the API to find out someone else's role, designation,
--    department, employment type or remote status. They are only needed
--    inside can_read_handbook_doc() and can_read_notice(), which run as the
--    owner and keep working. Nothing in the app calls them directly.
--
-- 2. search_my_reports() runs with the owner's rights but had no fixed
--    search_path.
--
-- Run after 20261116000004.

revoke all on function public.audience_rule_matches(text, text, uuid) from public, anon, authenticated;
revoke all on function public.audience_matches(jsonb, uuid) from public, anon, authenticated;

alter function public.search_my_reports(text) set search_path = public;
