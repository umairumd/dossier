import type { ActivityEventType } from "@/types/activity";

export type ActivityCategory =
  | "people"
  | "attendance"
  | "reports"
  | "organization"
  | "settings"
  | "clients";

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  people: "People",
  attendance: "Attendance & Leave",
  reports: "Reports",
  organization: "Departments & Templates",
  settings: "Settings",
  clients: "Clients",
};

export const EVENT_CATEGORY: Record<ActivityEventType, ActivityCategory> = {
  employee_invited: "people",
  employee_onboarded: "people",
  employee_edited: "people",
  record_exported: "people",
  employee_deactivated: "people",
  employee_reactivated: "people",
  employee_archived: "people",
  employee_restored: "people",
  department_assigned: "people",
  supervisor_assigned: "people",
  attendance_recorded: "attendance",
  leave_approved: "attendance",
  leave_rejected: "attendance",
  accrual_run: "attendance",
  leave_balance_adjusted: "attendance",
  leave_year_encashed: "attendance",
  shift_assigned: "attendance",
  report_submitted: "reports",
  report_commented: "reports",
  report_reacted: "reports",
  department_created: "organization",
  department_edited: "organization",
  department_archived: "organization",
  template_created: "organization",
  template_edited: "organization",
  template_archived: "organization",
  template_assigned: "organization",
  handbook_published: "organization",
  item_awarded: "people",
  item_revoked: "people",
  notice_posted: "organization",
  notice_acknowledged: "people",
  task_created: "reports",
  task_completed: "reports",
  org_settings_changed: "settings",
  files_removed: "settings",
  client_created: "clients",
  client_edited: "clients",
  client_section_saved: "clients",
  client_feedback_added: "clients",
  client_vault_revealed: "clients",
  invoice_created: "clients",
  invoice_sent: "clients",
  invoice_paid: "clients",
  document_created: "clients",
  document_sent: "clients",
  document_accepted: "clients",
};

// Minimal colour per kind of activity: a faint tint on the icon chip and the
// icon in the same hue. Text stays neutral.
export const CATEGORY_TONE: Record<ActivityCategory, string> = {
  reports:
    "bg-ok/10 text-ok ring-ok/20",
  people:
    "bg-info/10 text-info ring-info/20",
  attendance:
    "bg-warn/10 text-warn ring-warn/20",
  organization:
    "bg-leave/10 text-leave ring-leave/20",
  settings: "bg-fill-hover text-foreground/70 ring-edge",
  clients: "bg-info/10 text-info ring-info/20",
};
