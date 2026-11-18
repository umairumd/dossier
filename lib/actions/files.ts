"use server";

import { fileOwner } from "@/lib/storage/owners";
import {
  finishUpload,
  getFile,
  linkToOpen,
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
}): Promise<{ ok: true; fileId: string; uploadUrl: string; contentType: string } | { ok: false; error: string }> {
  const me = await getCurrentProfile();
  if (!me?.organization_id || !me.is_active) return { ok: false, error: "Sign in again to add files." };
  const owner = fileOwner(input.ownerType);
  const ownerId = input.ownerId && UUID.test(input.ownerId) ? input.ownerId : null;
  if (!owner || (input.ownerId && !ownerId)) return { ok: false, error: NOT_ALLOWED };
  if (!(await owner.canAttach(me, ownerId))) return { ok: false, error: NOT_ALLOWED };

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
): Promise<{ ok: true; file: StoredFile } | { ok: false; error: string }> {
  const me = await getCurrentProfile();
  if (!me || !UUID.test(fileId)) return { ok: false, error: "That upload wasn't found." };
  return finishUpload(createAdminClient(), fileId, me.id);
}

/** A link to open one file, good for a few minutes. */
export async function getFileLink(fileId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const me = await getCurrentProfile();
  const missing = { ok: false as const, error: "That file isn't available." };
  if (!me?.organization_id || !UUID.test(fileId)) return missing;
  const file = await getFile(createAdminClient(), fileId);
  if (!file || file.organizationId !== me.organization_id || file.status === "deleting") return missing;

  // Their own upload that isn't attached yet (the preview while writing).
  const ownDraft = file.uploadedBy === me.id && file.status !== "attached";
  if (!ownDraft) {
    const owner = fileOwner(file.ownerType);
    if (!owner || !file.ownerId || file.status !== "attached") return missing;
    if (!(await owner.canRead(me, file.ownerId))) return missing;
  }
  const url = linkToOpen(file);
  return url ? { ok: true, url } : missing;
}

/** Removes a file: its uploader, or anyone who may change what it belongs to. */
export async function removeFile(fileId: string): Promise<{ ok: boolean; error?: string }> {
  const me = await getCurrentProfile();
  const refused = { ok: false, error: "You can't remove that file." };
  if (!me?.organization_id || !UUID.test(fileId)) return refused;
  const admin = createAdminClient();
  const file = await getFile(admin, fileId);
  if (!file || file.organizationId !== me.organization_id) return refused;
  if (file.uploadedBy !== me.id) {
    const owner = fileOwner(file.ownerType);
    if (!owner || !file.ownerId || !(await owner.canAttach(me, file.ownerId))) return refused;
  }
  await removeFiles(admin, [fileId]);
  return { ok: true };
}
