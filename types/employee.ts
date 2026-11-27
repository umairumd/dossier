import type { UserRole } from "@/types/profile";
import type {
  ReportStats,
  TenureSubmissionRate,
} from "@/lib/helpers/report-stats";

// Archived: soft-removed from the active org (excluded from active
// rosters), reports kept. Invited: account created with a temporary
// password, has_onboarded is still false. Active: has_onboarded is true.
// Disabled: is_active=false (banned via the Admin API) but not archived.
// Archived takes priority over all other signals — an archived employee
// is never shown as anything else.
export type EmployeeStatus =
  | "archived"
  | "invited"
  | "active"
  | "disabled";

export interface EmployeeListItem {
  id: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  department_ids: string[];
  department_names: string[];
  /** Departments this person manages. */
  managed_department_ids: string[];
  client_access: "none" | "assigned" | "all";
  finance: boolean;
  documents: boolean;
  organization_id: string | null;
  supervisor_ids: string[];
  is_active: boolean;
  archived_at: string | null;
  invited_at: string | null;
  last_sign_in_at: string | null;
  last_seen_at: string | null;
  status: EmployeeStatus;
  designation: string | null;
  /** Shown in the handbook's Who to ask card. */
  ask_me_about?: string | null;
  is_remote: boolean;
  employment_type: "full_time" | "part_time";
  avatar_url: string | null;
  avatar: unknown | null;
  template_id: string | null;
  date_of_birth: string | null;
  exclude_from_attendance: boolean;
  is_reporting: boolean;
  leave_balance: number;
  created_at: string;
  /** First day of leave-contract anniversary month (YYYY-MM-DD). */
  contract_start: string;
}

export interface EmployeeDetail extends EmployeeListItem {
  report_count: number;
  stats: ReportStats;
  tenure_rate: TenureSubmissionRate;
}
