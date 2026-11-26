import type { Profile, UserRole } from "@/types/profile";

/**
 * What a person can do, read from facts rather than a role name.
 * Owners and admins can do everything; everyone else is a member with
 * grants: managing departments, supervising people, reporting.
 */
type Who = Pick<Profile, "role"> & Partial<Pick<Profile, "managed_department_ids" | "is_supervisor">>;

export function isLeader(role: UserRole | string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** Manages at least one department. */
export function managesTeam(who: Who): boolean {
  return (who.managed_department_ids?.length ?? 0) > 0;
}

/** Has people to look after: owners, admins, department managers, supervisors. */
export function hasTeam(who: Who): boolean {
  return isLeader(who.role) || managesTeam(who) || Boolean(who.is_supervisor);
}
