"use server";

import {
  linkForViewer,
  linksForViewer,
  type FileLinks,
} from "@/lib/storage/access";
import { fileOwner } from "@/lib/storage/owners";
import { isImageType } from "@/lib/storage/rules";
import {
  finishUpload,
  getFile,
  removeFiles,
  startUpload,
  type StoredFile,
} from "@/lib/storage/files";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

// What the browser may ask of storage. Every request is checked against
// lib/storage/owners.ts: a kind of attachment that is not registered there
// is refused, so these can exist before any feature uses them.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_ALLOWED = "You can't add files here.";

export async function requestFileUpload(input: {
  ownerType: string;
  ownerId: string | null;
  name: string;
  contentType: string;
  sizeBytes: number;
}): Promise<
  | {
      ok: true;
      fileId: string;
      uploadUrl: string;
      contentType: string;
      previewUploadUrl: string | null;
    }
  | { ok: false; error: string }
> {
  const me = await getCurrentProfile();
  if (!me?.organization_id || !me.is_active)
    return { ok: false, error: "Sign in again to add files." };
  const owner = fileOwner(input.ownerType);
  const ownerId =
    input.ownerId && UUID.test(input.ownerId) ? input.ownerId : null;
  if (!owner || (input.ownerId && !ownerId))
    return { ok: false, error: NOT_ALLOWED };
  // Permission and the item's file count at once: each is a trip to the database.
  const [allowed, existing] = await Promise.all([
    owner.canAttach(me, ownerId),
    ownerId
      ? createAdminClient()
          .from("files")
          .select("id", { count: "exact", head: true })
          .eq("owner_type", input.ownerType)
          .eq("owner_id", ownerId)
          .neq("status", "deleting")
      : Promise.resolve({ count: 0 }),
  ]);
  if (!allowed) return { ok: false, error: NOT_ALLOWED };
  if (
    owner.only === "images" &&
    !isImageType(String(input.contentType ?? ""))
  ) {
    return {
      ok: false,
      error: "Only pictures can be added here (PNG, JPG, WebP or GIF).",
    };
  }
  if ((existing.count ?? 0) >= owner.maxFiles) {
    return {
      ok: false,
      error: `That's the most files this can hold (${owner.maxFiles}). Remove one to add another.`,
    };
  }

  return startUpload(createAdminClient(), {
    organizationId: me.organization_id,
    uploadedBy: me.id,
    ownerType: input.ownerType,
    ownerId,
    name: String(input.name ?? ""),
    contentType: String(input.contentType ?? ""),
    sizeBytes: Number(input.sizeBytes),
  });
}

export async function confirmFileUpload(
  fileId: string,
  /** The browser also sent a small preview of the picture. */
  withPreview = false,
): Promise<{ ok: true; file: StoredFile } | { ok: false; error: string }> {
  const me = await getCurrentProfile();
  if (!me || !UUID.test(fileId))
    return { ok: false, error: "That upload wasn't found." };
  return finishUpload(createAdminClient(), fileId, me.id, withPreview === true);
}

/** A link to open one file, good for a few minutes. */
export async function getFileLink(
  fileId: string,
  mode: "view" | "download" = "view",
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const missing = { ok: false as const, error: "That file isn't available." };
  if (!UUID.test(fileId)) return missing;
  const url = await linkForViewer(
    await getCurrentProfile(),
    fileId,
    mode === "download" ? "download" : "view",
  );
  return url ? { ok: true, url } : missing;
}

/** Viewing links for the files a page shows, in one request. */
export async function getFileLinks(
  fileIds: string[],
): Promise<Record<string, FileLinks>> {
  const ids = (Array.isArray(fileIds) ? fileIds : []).filter(
    (id) => typeof id === "string" && UUID.test(id),
  );
  return linksForViewer(await getCurrentProfile(), ids);
}

/** Removes a file: its uploader, or anyone who manages what it belongs to. */
export async function removeFile(
  fileId: string,
): Promise<{ ok: boolean; error?: string }> {
  const me = await getCurrentProfile();
  const refused = { ok: false, error: "You can't remove that file." };
  if (!me?.organization_id || !UUID.test(fileId)) return refused;
  const admin = createAdminClient();
  const file = await getFile(admin, fileId);
  if (!file || file.organizationId !== me.organization_id) return refused;
  // Their own upload that isn't attached yet can always be taken back.
  // Once attached, only someone who manages what it belongs to removes it.
  if (file.uploadedBy !== me.id || file.status === "attached") {
    const owner = fileOwner(file.ownerType);
    if (!owner || !file.ownerId || !(await owner.canManage(me, file.ownerId)))
      return refused;
  }
  await removeFiles(admin, [fileId]);
  return { ok: true };
}
