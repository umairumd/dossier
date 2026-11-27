/**
 * Three roles. "Manager" is not one: it is a member who manages a
 * department (department_managers) — see managesTeam / hasTeam in
 * lib/helpers/access.ts.
 */
export type UserRole = "owner" | "admin" | "member";

export interface Profile {
  id: string;
  /** The account (auth.users) behind this profile; one account can have a profile per organization. */
  user_id: string;
  full_name: string;
  role: UserRole;
  organization_id: string | null;
  department_ids: string[];
  /** Departments this person manages (department_managers). */
  managed_department_ids: string[];
  supervisor_ids: string[];
  is_supervisor: boolean;
  is_active: boolean;
  /** Which clients a member sees (owners and admins: all). */
  client_access: "none" | "assigned" | "all";
  /** Owners only: their own actions are not written to the activity log. */
  activity_muted: boolean;
  /** May see amounts and bank details, and issue invoices. */
  finance: boolean;
  /** May draft proposals and agreements. */
  documents: boolean;
  has_onboarded: boolean;
  is_reporting: boolean;
  /** Left out of the attendance sheet, so leave doesn't apply to them. */
  exclude_from_attendance?: boolean;
  designation: string | null;
  is_remote: boolean;
  employment_type: "full_time" | "part_time";
  avatar_url: string | null;
  /** Buddy recipe (profiles.avatar). Null until sanitizeAvatar fills the default. */
  avatar: unknown | null;
  template_id: string | null;
  date_of_birth?: string | null;
  last_seen_at?: string | null;
  created_at: string;
  /** When they finished setting up their account. Null until then. */
  onboarded_at?: string | null;
  /** First day of leave-contract anniversary month (YYYY-MM-DD). */
  contract_start: string;
}
