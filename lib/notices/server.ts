import { firstName } from "@/lib/helpers/text";
import { createAdminClient } from "@/lib/supabase/admin";
import { matchesHandbookAudience, type AudiencePerson } from "@/lib/handbook/audience";
import type { Notice, NoticeProgress } from "@/types/notice";
import type { Profile } from "@/types/profile";

// Server-only helpers for notices: the people an audience can reach, and
// what the signed-in person is allowed to post. Not a "use server" file.

export type PoolPerson = AudiencePerson & {
  full_name: string;
  avatar: unknown | null;
};

export async function loadAudiencePool(orgId: string): Promise<PoolPerson[]> {
  const admin = createAdminClient();
  const [{ data: profiles }, { data: memberships }, { data: supervisors }] = await Promise.all([
    admin
      .from("profiles")
      .select("id, full_name, role, designation, employment_type, is_remote, avatar")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .is("archived_at", null)
      .order("full_name", { ascending: true }),
    admin.from("profile_departments").select("profile_id, department_id"),
    admin.from("member_supervisors").select("supervisor_id"),
  ]);
  const departmentsBy = new Map<string, string[]>();
  for (const row of memberships ?? []) {
    const list = departmentsBy.get(row.profile_id) ?? [];
    list.push(row.department_id);
    departmentsBy.set(row.profile_id, list);
  }
  const supervisorIds = new Set((supervisors ?? []).map((row) => row.supervisor_id as string));
  const { data: managerRows } = await admin.from("department_managers").select("profile_id");
  const managerIds = new Set((managerRows ?? []).map((row) => row.profile_id as string));
  return (profiles ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    role: row.role,
    designation: row.designation,
    employment_type: (row.employment_type ?? "full_time") as "full_time" | "part_time",
    is_remote: Boolean(row.is_remote),
    avatar: row.avatar,
    department_ids: departmentsBy.get(row.id) ?? [],
    is_supervisor: supervisorIds.has(row.id),
    is_manager: managerIds.has(row.id),
  }));
}

export type PostingRights = {
  /** Owners and admins: any audience, anyone. */
  all: boolean;
  /** Departments this person manages (announcements to these only). */
  departmentIds: string[];
  /** People this person can send a personal notice to. */
  personIds: string[];
};

export async function getPostingRights(me: Profile): Promise<PostingRights> {
  if (!me.organization_id) return { all: false, departmentIds: [], personIds: [] };
  if (me.role === "owner" || me.role === "admin") {
    return { all: true, departmentIds: [], personIds: [] };
  }
  const admin = createAdminClient();
  const [{ data: managed }, { data: supervised }] = await Promise.all([
    admin.from("department_managers").select("department_id").eq("profile_id", me.id),
    admin.from("member_supervisors").select("member_id").eq("supervisor_id", me.id),
  ]);
  const departmentIds = (managed ?? []).map((row) => row.department_id as string);
  const { data: members } = departmentIds.length
    ? await admin.from("profile_departments").select("profile_id").in("department_id", departmentIds)
    : { data: [] as { profile_id: string }[] };
  const personIds = [
    ...new Set([
      ...(members ?? []).map((row) => row.profile_id as string),
      ...(supervised ?? []).map((row) => row.member_id as string),
    ]),
  ].filter((id) => id !== me.id);
  return { all: false, departmentIds, personIds };
}

export function canPostAnything(rights: PostingRights): boolean {
  return rights.all || rights.departmentIds.length > 0 || rights.personIds.length > 0;
}

/**
 * For each notice the viewer may manage (their own, or any for owners and
 * admins): how many people it reaches, how many saw it and how many confirmed.
 */
export async function getNoticeProgress(
  notices: Notice[],
  viewer: Profile,
  pool: PoolPerson[],
): Promise<Record<string, NoticeProgress>> {
  const leader = viewer.role === "owner" || viewer.role === "admin";
  const mine = notices.filter((notice) => leader || notice.createdBy === viewer.id);
  if (mine.length === 0) return {};
  const { data: receipts } = await createAdminClient()
    .from("notice_receipts")
    .select("notice_id, profile_id, seen_at, acknowledged_at")
    .in(
      "notice_id",
      mine.map((notice) => notice.id),
    );
  const byNotice = new Map<string, Map<string, { seen: boolean; acked: boolean }>>();
  for (const row of receipts ?? []) {
    const map = byNotice.get(row.notice_id) ?? new Map();
    map.set(row.profile_id, { seen: Boolean(row.seen_at), acked: Boolean(row.acknowledged_at) });
    byNotice.set(row.notice_id, map);
  }
  const result: Record<string, NoticeProgress> = {};
  for (const notice of mine) {
    const people =
      notice.kind === "personal"
        ? pool.filter((person) => person.id === notice.targetProfileId)
        : pool.filter(
            (person) =>
              person.id !== notice.createdBy &&
              matchesHandbookAudience(person, { kind: "policy", jdDesignation: null, audiences: notice.audiences }),
          );
    const states = byNotice.get(notice.id) ?? new Map();
    const waiting = people.filter((person) => {
      const state = states.get(person.id);
      return notice.requiresAck ? !state?.acked : !state?.seen;
    });
    result[notice.id] = {
      total: people.length,
      seen: people.filter((person) => states.get(person.id)?.seen).length,
      acknowledged: people.filter((person) => states.get(person.id)?.acked).length,
      waitingNames: waiting.slice(0, 3).map((person) => firstName(person.full_name)),
      waitingCount: waiting.length,
    };
  }
  return result;
}
