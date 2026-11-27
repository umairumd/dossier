import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getPostingRights } from "@/lib/notices/server";
import {
  MAX_REPORT_FILES,
  REPORT_FILES_FOR_EVERYONE,
} from "@/lib/reports/constants";
import { MAX_STAFF_DOCUMENTS } from "./rules";
import { getTaskRights, canEditTask, type TaskRow } from "@/lib/tasks/rights";
import type { Profile } from "@/types/profile";
import { clientContext, gateClient } from "@/lib/clients/access";
import { MAX_CLIENT_FILES } from "@/lib/clients/types";
import { MAX_BRAND_ASSETS } from "@/lib/clients/brand";

// What files can belong to, and who decides.
//
// This is the one place a feature plugs into storage. To let something take
// attachments (tasks, reports, announcements ...):
//
//   1. add its name to FileOwnerType;
//   2. add an entry to FILE_OWNERS saying who may add a file to it and who
//      may open one, reusing the checks that feature already has;
//   3. call attachFiles() when the thing is saved and deleteFilesFor() when
//      it is deleted (lib/storage/files.ts);
//   4. use uploadFile() in its form (lib/storage/client.ts).
//
// Until a type has an entry here, nobody can upload for it, whatever the
// browser sends: the registry is the permission.

export type FileOwnerType =
  | "task"
  | "report"
  | "notice"
  | "handbook_doc"
  | "staff_document"
  | "application"
  | "careers_site"
  | "client"
  | "client_brand"
  | "client_note";

export interface FileOwner {
  /** Most files one item may have. */
  maxFiles: number;
  /**
   * May this person add a file? `ownerId` is null while the item is still
   * being written (a new comment): answer for "may they create one at all".
   */
  canAttach: (me: Profile, ownerId: string | null) => Promise<boolean>;
  /** Set when only pictures are taken. */
  only?: "images";
  /**
   * May this person open a file that belongs to this item? `ownerId` is null
   * only for kinds that keep files without an item (handbook pictures).
   */
  canRead: (me: Profile, ownerId: string | null) => Promise<boolean>;
  /** May this person remove a file someone else added to this item? */
  canManage: (me: Profile, ownerId: string) => Promise<boolean>;
}

/** The task as this person is allowed to see it (row level security decides), or null. */
async function visibleTask(
  taskId: string,
): Promise<(TaskRow & { archived_at: string | null }) | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tasks")
    .select(
      "id, organization_id, owner_id, created_by, department_id, archived_at",
    )
    .eq("id", taskId)
    .maybeSingle();
  return (data as (TaskRow & { archived_at: string | null }) | null) ?? null;
}

/**
 * Staff documents: an active owner or admin, and a person in their own
 * organization. Nobody else, including the person the documents are about.
 */
async function mayHandleStaffDocuments(
  me: Profile,
  profileId: string | null,
): Promise<boolean> {
  if (
    !profileId ||
    !me.is_active ||
    (me.role !== "owner" && me.role !== "admin")
  )
    return false;
  const { data } = await createAdminClient()
    .from("profiles")
    .select("organization_id")
    .eq("id", profileId)
    .maybeSingle();
  return Boolean(data && data.organization_id === me.organization_id);
}

/**
 * Applicants' CVs: an active owner or admin, and an application in their own
 * organization. Applicants upload through the public apply form, which does
 * not go through here (lib/hiring/public.ts checks its own limits).
 */
function isHiringAdmin(me: Profile): boolean {
  return me.is_active && (me.role === "owner" || me.role === "admin");
}

async function mayHandleApplication(
  me: Profile,
  applicationId: string | null,
): Promise<boolean> {
  if (
    !applicationId ||
    !me.is_active ||
    (me.role !== "owner" && me.role !== "admin")
  )
    return false;
  const { data } = await createAdminClient()
    .from("hiring_applications")
    .select("organization_id")
    .eq("id", applicationId)
    .maybeSingle();
  return Boolean(data && data.organization_id === me.organization_id);
}

/** The notice as this person is allowed to see it (row level security decides), or null. */
async function visibleNotice(
  noticeId: string,
): Promise<{ created_by: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notices")
    .select("id, created_by")
    .eq("id", noticeId)
    .maybeSingle();
  return (data as { created_by: string | null } | null) ?? null;
}

const isLeader = (me: Profile) =>
  me.is_active && (me.role === "owner" || me.role === "admin");

/** The report as this person is allowed to see it (row level security decides), or null. */
async function visibleReport(
  reportId: string,
): Promise<{ author_id: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("daily_reports")
    .select("id, author_id")
    .eq("id", reportId)
    .maybeSingle();
  return (data as { author_id: string } | null) ?? null;
}

/** The client, if this person may see it: client access, and assigned when that is all they have. */
async function visibleClient(clientId: string | null): Promise<boolean> {
  if (!clientId) return false;
  const ctx = await clientContext();
  if (!ctx) return false;
  return Boolean(await gateClient(ctx, clientId));
}

/** The client an update (client_notes row) belongs to, with its author. */
async function noteOwner(noteId: string | null): Promise<{ clientId: string; authorId: string | null } | null> {
  if (!noteId) return null;
  const { data } = await createAdminClient().from("client_notes").select("client_id, author_id").eq("id", noteId).is("deleted_at", null).maybeSingle();
  return data ? { clientId: data.client_id as string, authorId: (data.author_id as string | null) ?? null } : null;
}

export const FILE_OWNERS: Partial<Record<FileOwnerType, FileOwner>> = {
  // The brand kit's logos, references and guide: the whole crew keeps the kit
  // up to date, so anyone who sees the client adds, opens and removes them.
  client_brand: {
    maxFiles: MAX_BRAND_ASSETS,
    canAttach: async (me, clientId) => me.is_active && (await visibleClient(clientId)),
    canRead: async (_me, clientId) => visibleClient(clientId),
    canManage: async (_me, clientId) => visibleClient(clientId),
  },
  // Files on a client update. While the update is being written there is no
  // id yet: anyone with client access may upload; the post attaches them.
  client_note: {
    maxFiles: 10,
    canAttach: async (me, noteId) => {
      if (!me.is_active) return false;
      if (!noteId) return Boolean(await clientContext());
      const note = await noteOwner(noteId);
      return Boolean(note && note.authorId === me.id && (await visibleClient(note.clientId)));
    },
    canRead: async (_me, noteId) => {
      const note = await noteOwner(noteId);
      return Boolean(note && (await visibleClient(note.clientId)));
    },
    canManage: async (me, noteId) => {
      const note = await noteOwner(noteId);
      return Boolean(note && (isLeader(me) || note.authorId === me.id));
    },
  },
  // Client files (briefs, brand assets, signed papers): added and opened by
  // whoever can see the client; removed by leaders and the person who added it.
  client: {
    maxFiles: MAX_CLIENT_FILES,
    canAttach: async (me, clientId) => me.is_active && (await visibleClient(clientId)),
    canRead: async (_me, clientId) => visibleClient(clientId),
    canManage: async (me, clientId) => isLeader(me) || visibleClient(clientId),
  },
  // Daily reports: files are added while writing one, through a "files"
  // question in the template. Opened by whoever can read the report.
  // Owners and admins only until REPORT_FILES_FOR_EVERYONE is turned on.
  report: {
    maxFiles: MAX_REPORT_FILES,
    canAttach: async (me, reportId) => {
      if (!REPORT_FILES_FOR_EVERYONE && !isLeader(me)) return false;
      if (!reportId) return me.is_active;
      return (await visibleReport(reportId))?.author_id === me.id;
    },
    canRead: async (_me, reportId) =>
      Boolean(reportId && (await visibleReport(reportId))),
    canManage: async (me, reportId) => {
      if (isLeader(me)) return true;
      return (await visibleReport(reportId))?.author_id === me.id;
    },
  },
  // Announcements and personal notices: files are added while writing one,
  // by anyone who may post, and opened by whoever can see the notice.
  notice: {
    maxFiles: 5,
    canAttach: async (me, noticeId) => {
      if (noticeId) return false;
      const rights = await getPostingRights(me);
      return (
        rights.all ||
        rights.departmentIds.length > 0 ||
        rights.personIds.length > 0
      );
    },
    canRead: async (_me, noticeId) =>
      Boolean(noticeId && (await visibleNotice(noticeId))),
    canManage: async (me, noticeId) => {
      if (isLeader(me)) return true;
      return (await visibleNotice(noticeId))?.created_by === me.id;
    },
  },
  // Handbook pictures: added by owners and admins in the editor. Anyone in
  // the organization can load one; the page's text is what has an audience.
  handbook_doc: {
    maxFiles: 60,
    only: "images",
    canAttach: async (me) => isLeader(me),
    canRead: async (me) => me.is_active,
    canManage: async (me) => isLeader(me),
  },
  careers_site: {
    // The careers site's logos and pictures. They're shown publicly on that
    // site, so only owners and admins of the organization add or remove them.
    maxFiles: 12,
    only: "images",
    canAttach: async (me, ownerId) => isHiringAdmin(me) && ownerId === me.organization_id,
    canRead: async (me) => me.is_active,
    canManage: async (me, ownerId) => isHiringAdmin(me) && ownerId === me.organization_id,
  },
  application: {
    // Files from the form plus what admins add later: test tasks, portfolios.
    maxFiles: 20,
    canAttach: mayHandleApplication,
    canRead: mayHandleApplication,
    canManage: mayHandleApplication,
  },
  staff_document: {
    maxFiles: MAX_STAFF_DOCUMENTS,
    canAttach: mayHandleStaffDocuments,
    canRead: mayHandleStaffDocuments,
    canManage: mayHandleStaffDocuments,
  },
  // Tasks: like comments, anyone who can see a task can add a file to it
  // and open its files. Files are added to a task that exists, not before.
  task: {
    maxFiles: 20,
    canAttach: async (_me, taskId) => {
      if (!taskId) return false;
      const task = await visibleTask(taskId);
      return Boolean(task && !task.archived_at);
    },
    canRead: async (_me, taskId) =>
      Boolean(taskId && (await visibleTask(taskId))),
    canManage: async (me, taskId) => {
      const task = await visibleTask(taskId);
      if (!task) return false;
      return canEditTask(await getTaskRights(me), me.id, task);
    },
  },
};

export function fileOwner(type: string): FileOwner | null {
  return (FILE_OWNERS as Record<string, FileOwner | undefined>)[type] ?? null;
}
