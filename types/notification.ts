export type NotificationType =
  | "leave_approved"
  | "leave_rejected"
  | "report_deadline"
  | "employee_invited"
  | "employee_onboarded"
  | "attendance_fine"
  | "leave_request_submitted"
  | "shift_assigned"
  | "template_assigned"
  | "supervisor_assigned"
  | "employee_deactivated"
  | "employee_archived"
  | "birthday"
  | "report_commented"
  | "report_reaction"
  | "leave_balance_adjusted"
  | "team_report_commented"
  | "profile_updated"
  | "handbook_published"
  | "handbook_reminder"
  | "item_awarded"
  | "birthday_wish"
  | "notice_posted"
  | "notice_acknowledged"
  | "task_assigned"
  | "task_commented"
  | "task_done"
  | "task_due"
  | "client_assigned"
  | "client_mention"
  | "client_rule"
  | "client_briefing";

export interface Notification {
  id: string;
  org_id: string;
  profile_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  /** Set when the person follows or dismisses the For you row. Null means it still shows. */
  cleared_at: string | null;
  created_at: string;
  /** For you only: a birthday row this person already sent wishes for. */
  wished?: boolean;
}
