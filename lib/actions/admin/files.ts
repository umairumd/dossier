"use server";

import { revalidatePath } from "next/cache";
import { getActorLogContext, logActivity } from "@/lib/helpers/activity-log";
import { linkToOpen, removeFiles } from "@/lib/storage/files";
import { isStorageConfigured } from "@/lib/storage/r2";
import {
  CLEANUP_RUN_LIMIT,
  KEPT_FROM_CLEANUP,
  MAX_REMOVE_AT_ONCE,
  checkCleanupRule,
  cleanupCutoff,
  cleanupRuleLabel,
  formatBytes,
} from "@/lib/storage/rules";
import { previewCleanup, type CleanupPreview } from "@/lib/supabase/queries/admin/files";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/require-admin";

// Activity > Files, for owners and admins: open any file the organization
// stores, and remove files to free space. Removing is the one way an
// attached file is ever deleted on purpose, so every removal is written to
// Activity with who did it.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A link to open one of the organization's files, good for a few minutes. */
export async function openStoredFile(
  fileId: string,
  mode: "view" | "download" = "view",
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const missing = { ok: false as const, error: "That file isn't available." };
  let userId: string;
  try {
    userId = (await requireAdminUser()).id;
  } catch {
    return missing;
  }
  if (!UUID.test(fileId)) return missing;
  const admin = createAdminClient();
  const { orgId } = await getActorLogContext(userId);
  if (!orgId) return missing;
  const { data: file } = await admin
    .from("files")
    .select("object_key, name, content_type")
    .eq("id", fileId)
    .eq("organization_id", orgId)
    .neq("status", "deleting")
    .maybeSingle();
  if (!file) return missing;
  const url = linkToOpen({
    objectKey: file.object_key as string,
    name: file.name as string,
    contentType: file.content_type as string,
  }, mode === "download" ? "download" : "view");
  return url ? { ok: true, url } : missing;
}

/** Removes files for good. They disappear from whatever they were attached to. */
export async function removeStoredFiles(
  fileIds: string[],
): Promise<{ ok: true; removed: number; freedBytes: number } | { ok: false; error: string }> {
  let userId: string;
  try {
    userId = (await requireAdminUser()).id;
  } catch {
    return { ok: false, error: "Only owners and admins can remove files." };
  }
  const ids = [...new Set((Array.isArray(fileIds) ? fileIds : []).filter((id) => typeof id === "string" && UUID.test(id)))];
  if (ids.length === 0) return { ok: false, error: "Choose at least one file." };
  if (ids.length > MAX_REMOVE_AT_ONCE) {
    return { ok: false, error: `Remove up to ${MAX_REMOVE_AT_ONCE} files at a time.` };
  }
  if (!isStorageConfigured()) return { ok: false, error: "File storage isn't connected." };

  const admin = createAdminClient();
  const { orgId, actorName } = await getActorLogContext(userId);
  if (!orgId) return { ok: false, error: "Couldn't remove the files. Try again." };

  // Only this organization's files, whatever ids were sent.
  const { data: rows, error } = await admin
    .from("files")
    .select("id, name, size_bytes")
    .eq("organization_id", orgId)
    .in("id", ids);
  if (error) return { ok: false, error: "Couldn't remove the files. Try again." };
  const found = rows ?? [];
  if (found.length === 0) return { ok: false, error: "Those files are already gone." };

  await removeFiles(admin, found.map((row) => row.id as string));

  const freedBytes = found.reduce((sum, row) => sum + Number(row.size_bytes), 0);
  const label = found.length === 1 ? `"${found[0].name as string}"` : `${found.length} files`;
  await logActivity({
    orgId,
    eventType: "files_removed",
    actorId: userId,
    actorName: actorName ?? undefined,
    entityType: "files",
    entityName: `${label} (${formatBytes(freedBytes)})`,
    metadata: {
      count: found.length,
      freed_bytes: freedBytes,
      names: found.slice(0, 20).map((row) => row.name as string),
    },
  });

  revalidatePath("/organization/files");
  return { ok: true, removed: found.length, freedBytes };
}

/** What a clean-up rule would remove, before anything is removed. */
export async function previewStorageCleanup(input: {
  keepMonths: number;
  minBytes: number;
}): Promise<{ ok: true; preview: CleanupPreview } | { ok: false; error: string }> {
  const failed = { ok: false as const, error: "Couldn't work that out. Try again." };
  let userId: string;
  try {
    userId = (await requireAdminUser()).id;
  } catch {
    return failed;
  }
  const rule = checkCleanupRule(input);
  if (!rule) return { ok: false, error: "Choose an age or a size." };
  const { orgId } = await getActorLogContext(userId);
  if (!orgId) return failed;
  const preview = await previewCleanup(createAdminClient(), orgId, rule);
  return preview ? { ok: true, preview } : failed;
}

/**
 * Removes every file a clean-up rule matches, up to CLEANUP_RUN_LIMIT in one
 * run. Handbook files are never part of it. Written to Activity once, with
 * the rule that was used.
 */
export async function runStorageCleanup(input: {
  keepMonths: number;
  minBytes: number;
}): Promise<{ ok: true; removed: number; freedBytes: number; remaining: number } | { ok: false; error: string }> {
  let userId: string;
  try {
    userId = (await requireAdminUser()).id;
  } catch {
    return { ok: false, error: "Only owners and admins can remove files." };
  }
  const rule = checkCleanupRule(input);
  if (!rule) return { ok: false, error: "Choose an age or a size." };
  if (!isStorageConfigured()) return { ok: false, error: "File storage isn't connected." };

  const admin = createAdminClient();
  const { orgId, actorName } = await getActorLogContext(userId);
  if (!orgId) return { ok: false, error: "Couldn't remove the files. Try again." };
  // Worked out once, so a long run does not drift forward in time.
  const before = cleanupCutoff(rule.keepMonths)?.toISOString() ?? null;

  let removed = 0;
  let freedBytes = 0;
  while (removed < CLEANUP_RUN_LIMIT) {
    let query = admin
      .from("files")
      .select("id, size_bytes")
      .eq("organization_id", orgId)
      .neq("status", "deleting")
      .gte("size_bytes", rule.minBytes)
      .not("owner_type", "in", `(${KEPT_FROM_CLEANUP.join(",")})`)
      .order("size_bytes", { ascending: false })
      .limit(Math.min(MAX_REMOVE_AT_ONCE, CLEANUP_RUN_LIMIT - removed));
    if (before) query = query.lt("created_at", before);
    const { data: batch, error } = await query;
    if (error) {
      if (removed === 0) return { ok: false, error: "Couldn't remove the files. Try again." };
      break;
    }
    if (!batch || batch.length === 0) break;
    await removeFiles(admin, batch.map((row) => row.id as string));
    removed += batch.length;
    freedBytes += batch.reduce((sum, row) => sum + Number(row.size_bytes), 0);
  }

  const left = await previewCleanup(admin, orgId, rule);
  if (removed > 0) {
    await logActivity({
      orgId,
      eventType: "files_removed",
      actorId: userId,
      actorName: actorName ?? undefined,
      entityType: "files",
      entityName: `${removed} ${removed === 1 ? "file" : "files"} ${cleanupRuleLabel(rule)} (${formatBytes(freedBytes)})`,
      metadata: { count: removed, freed_bytes: freedBytes, keep_months: rule.keepMonths, min_bytes: rule.minBytes },
    });
  }
  revalidatePath("/organization/files");
  return { ok: true, removed, freedBytes, remaining: left?.count ?? 0 };
}
