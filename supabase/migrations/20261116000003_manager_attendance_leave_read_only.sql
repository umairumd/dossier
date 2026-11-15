-- Managers could write attendance and leave rows for their departments.
--
-- attendance_records_manager_all and leave_requests_manager_all were "for
-- all", so a manager could insert, change or delete those rows through the
-- API. The app has never offered that: the attendance grid is read-only for
-- managers, and leave is approved by owners and admins through
-- reviewLeaveRequestAction, which also updates the leave ledger. A leave
-- request approved straight in the table would skip the ledger and leave the
-- balance wrong.
--
-- Managers keep reading their departments' rows; writing is removed. Their
-- own leave requests still go through leave_requests_self_insert.
--
-- Run after 20261116000002.

drop policy if exists attendance_records_manager_all on public.attendance_records;
drop policy if exists attendance_records_select_as_manager on public.attendance_records;

create policy attendance_records_select_as_manager
  on public.attendance_records for select
  to authenticated
  using (
    (select public.current_profile_role()) = 'manager'
    and profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_profile_department_ids())
    )
  );

drop policy if exists leave_requests_manager_all on public.leave_requests;
drop policy if exists leave_requests_select_as_manager on public.leave_requests;

create policy leave_requests_select_as_manager
  on public.leave_requests for select
  to authenticated
  using (
    (select public.current_profile_role()) = 'manager'
    and profile_id in (
      select pd.profile_id
      from public.profile_departments pd
      where pd.department_id = any(public.current_profile_department_ids())
    )
  );
