import type { Profile } from "@/types/profile";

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
  | "task_comment"
  | "report"
  | "notice"
  | "handbook_doc";

export interface FileOwner {
  /** Most files one item may have. */
  maxFiles: number;
  /**
   * May this person add a file? `ownerId` is null while the item is still
   * being written (a new comment): answer for "may they create one at all".
   */
  canAttach: (me: Profile, ownerId: string | null) => Promise<boolean>;
  /** May this person open a file that belongs to this item? */
  canRead: (me: Profile, ownerId: string) => Promise<boolean>;
}

/** Empty on purpose: the base is in place, nothing takes attachments yet. */
export const FILE_OWNERS: Partial<Record<FileOwnerType, FileOwner>> = {};

export function fileOwner(type: string): FileOwner | null {
  return (FILE_OWNERS as Record<string, FileOwner | undefined>)[type] ?? null;
}
