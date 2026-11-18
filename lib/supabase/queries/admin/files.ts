import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import { latestSafetyCopy } from "@/lib/storage/backup";
import { isStorageConfigured } from "@/lib/storage/r2";
import { FILE_LIST_LIMIT, KEPT_FROM_CLEANUP, cleanupCutoff, orgLimitBytes, type CleanupRule } from "@/lib/storage/rules";

type AdminClient = ReturnType<typeof createAdminClient>;

// Everything behind Activity > Files: how much is stored, and each file with
// who added it and what it belongs to. Owners and admins only; read with the
// service role after that check, because nobody signed in can read the
// files table directly.

export interface ManagedFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  /** False for an upload that is not tied to anything yet. */
  attached: boolean;
  ownerType: string;
  uploaderName: string | null;
  createdAt: string;
}

export interface FileManager {
  /** False until the four R2 settings exist. */
  connected: boolean;
  /** False until the files migration has been run. */
  tableReady: boolean;
  usedBytes: number;
  limitBytes: number;
  files: ManagedFile[];
  /** True when there are more files than the page lists. */
  truncated: boolean;
  /** What each month's uploads use, newest first. Null until the clean-up migration is run. */
  byMonth: MonthUsage[] | null;
  /** What "keep the last month" would remove: the clean-up the page opens on. */
  defaultCleanup: CleanupPreview | null;
  /** The most recent nightly copy of the database, if one was made in the last few days. */
  safetyCopy: { date: string; complete: boolean; tables: number; bytes: number } | null;
}

/** The clean-up the page opens on. */
export const DEFAULT_CLEANUP: CleanupRule = { keepMonths: 1, minBytes: 0 };

export interface MonthUsage {
  /** YYYY-MM */
  month: string;
  count: number;
  bytes: number;
}

export interface CleanupPreview {
  count: number;
  bytes: number;
}

/** How many files a clean-up rule would remove, and how much room that frees. Null if it cannot be worked out. */
export async function previewCleanup(
  admin: AdminClient,
  organizationId: string,
  rule: CleanupRule,
): Promise<CleanupPreview | null> {
  const { data, error } = await admin.rpc("storage_cleanup_preview", {
    p_organization_id: organizationId,
    p_before: cleanupCutoff(rule.keepMonths)?.toISOString() ?? null,
    p_min_bytes: rule.minBytes,
    p_skip_types: KEPT_FROM_CLEANUP,
  });
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as { file_count: number; total_bytes: number } | undefined;
  return { count: Number(row?.file_count ?? 0), bytes: Number(row?.total_bytes ?? 0) };
}

export async function getFileManager(): Promise<FileManager> {
  await requireAdminUser();
  const me = await getCurrentProfile();
  const limitBytes = orgLimitBytes(process.env.STORAGE_ORG_LIMIT_GB);
  const empty: FileManager = {
    connected: isStorageConfigured(),
    tableReady: false,
    usedBytes: 0,
    limitBytes,
    files: [],
    truncated: false,
    byMonth: null,
    defaultCleanup: null,
    safetyCopy: null,
  };
  if (!me?.organization_id) return empty;

  const admin = createAdminClient();
  const [{ data: used, error: usedError }, { data: rows, error }, months, defaultCleanup, copy] = await Promise.all([
    admin.rpc("storage_used_bytes", { p_organization_id: me.organization_id }),
    admin
      .from("files")
      .select("id, name, content_type, size_bytes, status, owner_type, uploaded_by, created_at")
      .eq("organization_id", me.organization_id)
      .neq("status", "deleting")
      .order("size_bytes", { ascending: false })
      .limit(FILE_LIST_LIMIT + 1),
    admin.rpc("storage_by_month", { p_organization_id: me.organization_id }),
    previewCleanup(admin, me.organization_id, DEFAULT_CLEANUP),
    latestSafetyCopy(),
  ]);
  if (error || usedError) return empty;

  const listed = (rows ?? []).slice(0, FILE_LIST_LIMIT);
  const uploaderIds = [...new Set(listed.map((row) => row.uploaded_by as string | null).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const { data: people } = await admin.from("profiles").select("id, full_name").in("id", uploaderIds);
    for (const person of people ?? []) {
      if (person.full_name) names.set(person.id as string, person.full_name as string);
    }
  }

  return {
    connected: empty.connected,
    tableReady: true,
    usedBytes: Number(used ?? 0),
    limitBytes,
    files: listed.map((row) => ({
      id: row.id as string,
      name: row.name as string,
      contentType: row.content_type as string,
      sizeBytes: Number(row.size_bytes),
      attached: row.status === "attached",
      ownerType: row.owner_type as string,
      uploaderName: row.uploaded_by ? (names.get(row.uploaded_by as string) ?? null) : null,
      createdAt: row.created_at as string,
    })),
    truncated: (rows ?? []).length > FILE_LIST_LIMIT,
    defaultCleanup,
    safetyCopy: copy
      ? { date: copy.date, complete: copy.complete, tables: copy.tables.length, bytes: copy.totalBytes }
      : null,
    byMonth: months.error
      ? null
      : ((months.data ?? []) as { month: string; file_count: number; total_bytes: number }[]).map((row) => ({
          month: row.month,
          count: Number(row.file_count),
          bytes: Number(row.total_bytes),
        })),
  };
}
