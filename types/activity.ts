export type ActivityEventType =
  | "employee_invited"
  | "employee_onboarded"
  | "employee_edited"
  | "employee_deactivated"
  | "employee_reactivated"
  | "employee_archived"
  | "employee_restored"
  | "department_assigned"
  | "supervisor_assigned"
  | "template_assigned"
  | "shift_assigned"
  | "report_submitted"
  | "report_commented"
  | "report_reacted"
  | "department_created"
  | "department_edited"
  | "department_archived"
  | "attendance_recorded"
  | "leave_approved"
  | "leave_rejected"
  | "accrual_run"
  | "leave_balance_adjusted"
  | "leave_year_encashed"
  | "org_settings_changed"
  | "template_created"
  | "template_edited"
  | "template_archived"
  | "record_exported"
  | "handbook_published"
  | "item_awarded"
  | "item_revoked"
  | "notice_posted"
  | "notice_acknowledged"
  | "task_created"
  | "task_completed"
  | "files_removed"
  | "client_created"
  | "client_edited"
  | "client_section_saved"
  | "client_feedback_added"
  | "client_vault_revealed"
  | "invoice_created"
  | "invoice_sent"
  | "invoice_paid"
  | "document_created"
  | "document_sent"
  | "document_accepted";

export interface ActivityLogEntry {
  id: string;
  org_id: string;
  event_type: ActivityEventType;
  actor_id: string | null;
  actor_name: string | null;
  target_id: string | null;
  target_name: string | null;
  entity_type: string | null;
  entity_id: string | null;
  entity_name: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ActivityPageResult {
  items: ActivityLogEntry[];
  nextCursor: string | null;
  hasMore: boolean;
}

// Keep ActivityItem for backward compat with any remaining usages
export interface ActivityItem {
  id: string;
  type: string;
  label: string;
  timestamp: string;
  href?: string;
}
