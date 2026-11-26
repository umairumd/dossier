export interface DepartmentListItem {
  id: string;
  name: string;
  organization_id: string | null;
  /** Who manages it: any number, by name. */
  managers: { id: string; full_name: string; avatar: unknown | null }[];
  /** The managers' names joined with ", " (search, hints). Null when nobody does. */
  manager_name: string | null;
  employee_count: number;
  /** Active members, by name, for the faces on the department card. */
  members?: { id: string; name: string; avatar: unknown | null }[];
  archived_at: string | null;
  created_at: string;
  template_id: string | null;
}

export interface ManagerCandidate {
  id: string;
  full_name: string;
}

export interface DepartmentOption {
  id: string;
  name: string;
  manager_ids?: string[];
  manager_name?: string | null;
  template_id?: string | null;
}

export interface DepartmentMember {
  id: string;
  full_name: string;
  avatar: unknown | null;
  designation: string | null;
  is_remote: boolean;
  employment_type: "full_time" | "part_time";
  has_onboarded: boolean;
  is_reporting: boolean;
}

export interface DepartmentManager {
  id: string;
  full_name: string;
  designation: string | null;
  avatar: unknown | null;
}
