-- Four policies still compared a profile id with auth.uid(), the account id.
-- That only holds for an account's first organization (whose profile id
-- equals the account id). In any further organization the person saw none of
-- their buddy unlocks, birthday wishes or own activity entries, and could not
-- delete their notifications. They now use the profile in the active
-- organization, like every other policy (20261130000001).

drop policy if exists "avatar_unlocks_select_own" on public.avatar_unlocks;
create policy "avatar_unlocks_select_own"
  on public.avatar_unlocks for select
  to authenticated
  using (profile_id = (select public.current_profile_id()));

drop policy if exists "notifications_self_delete" on public.notifications;
create policy "notifications_self_delete"
  on public.notifications for delete
  to authenticated
  using (profile_id = (select public.current_profile_id()));

drop policy if exists "birthday_wishes_select_own" on public.birthday_wishes;
create policy "birthday_wishes_select_own"
  on public.birthday_wishes for select
  to authenticated
  using (from_id = (select public.current_profile_id()) or to_id = (select public.current_profile_id()));

drop policy if exists "activity_log_member_select" on public.activity_log;
create policy "activity_log_member_select"
  on public.activity_log for select
  to authenticated
  using (
    (select public.current_profile_role()) = 'member'
    and org_id = (select public.current_organization_id())
    and (actor_id = (select public.current_profile_id()) or target_id = (select public.current_profile_id()))
    and event_type = any (array[
      'employee_onboarded', 'employee_edited', 'employee_deactivated', 'employee_reactivated',
      'department_assigned', 'supervisor_assigned', 'template_assigned', 'shift_assigned',
      'report_submitted', 'attendance_recorded', 'leave_approved', 'leave_rejected', 'leave_balance_adjusted'
    ]::public.activity_event_type[])
  );
