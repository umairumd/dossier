import { createAdminClient } from "@/lib/supabase/admin";
import {
  deleteObject,
  downloadLink,
  headObject,
  isStorageConfigured,
  uploadLink,
} from "./r2";
import {
  MAX_FILE_BYTES,
  UNATTACHED_AFTER_HOURS,
  UPLOADS_PER_HOUR,
  checkUpload,
  fitsUnderLimit,
  isImageType,
  objectKey,
  orgLimitBytes,
  refusalMessage,
  MAX_PREVIEW_BYTES,
  previewKey,
} from "./rules";

// File records (public.files) and their life. Server only (not a "use
// server" file): callers have already decided the person may do this, using
// lib/storage/owners.ts.
//
//   startUpload    -> a row marked "pending" and a link to upload to
//   finishUpload   -> the file arrived and is the size it said: "uploaded"
//   attachFiles    -> it belongs to something now: "attached", kept
//   deleteFilesFor -> the thing was deleted: its files go with it
//   cleanUpStorage -> nightly: uploads nobody attached, and failed deletes

type AdminClient = ReturnType<typeof createAdminClient>;

export interface StoredFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  ownerType: string;
  ownerId: string | null;
  createdAt: string;
  /** A small preview is stored beside the picture. */
  hasPreview: boolean;
}

const COLUMNS =
  "id, name, content_type, size_bytes, uploaded_by, owner_type, owner_id, created_at, has_preview";

type Row = {
  id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  owner_type: string;
  owner_id: string | null;
  created_at: string;
  has_preview?: boolean | null;
};

function toFile(row: Row): StoredFile {
  return {
    id: row.id,
    name: row.name,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    uploadedBy: row.uploaded_by,
    ownerType: row.owner_type,
    ownerId: row.owner_id,
    createdAt: row.created_at,
    hasPreview: Boolean(row.has_preview),
  };
}

/** How much the organization is storing, and its limit. */
export async function getStorageUsage(
  admin: AdminClient,
  organizationId: string,
): Promise<{ usedBytes: number; limitBytes: number } | null> {
  const { data, error } = await admin.rpc("storage_used_bytes", {
    p_organization_id: organizationId,
  });
  if (error) return null;
  return {
    usedBytes: Number(data ?? 0),
    limitBytes: orgLimitBytes(process.env.STORAGE_ORG_LIMIT_GB),
  };
}

export type StartUploadResult =
  | {
      ok: true;
      fileId: string;
      uploadUrl: string;
      contentType: string;
      previewUploadUrl: string | null;
    }
  | { ok: false; error: string };

export async function startUpload(
  admin: AdminClient,
  input: {
    organizationId: string;
    uploadedBy: string;
    ownerType: string;
    ownerId: string | null;
    name: string;
    contentType: string;
    sizeBytes: number;
  },
): Promise<StartUploadResult> {
  if (!isStorageConfigured())
    return { ok: false, error: "Attachments aren't set up yet." };
  const refusal = checkUpload(input);
  if (refusal) return { ok: false, error: refusalMessage(refusal) };

  // One person cannot flood the bucket or the operation count.
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  // Both checks at once: each is a trip to the database.
  const [{ count, error: countError }, usage] = await Promise.all([
    admin
      .from("files")
      .select("id", { count: "exact", head: true })
      .eq("uploaded_by", input.uploadedBy)
      .gte("created_at", hourAgo),
    getStorageUsage(admin, input.organizationId),
  ]);
  if (countError)
    return { ok: false, error: "Attachments aren't available right now." };
  if ((count ?? 0) >= UPLOADS_PER_HOUR) {
    return {
      ok: false,
      error: "That's a lot of uploads in an hour. Try again a little later.",
    };
  }

  if (!usage)
    return { ok: false, error: "Attachments aren't available right now." };
  if (!fitsUnderLimit(usage.usedBytes, input.sizeBytes, usage.limitBytes)) {
    return {
      ok: false,
      error:
        "Your organization's file storage is full. Ask an owner or admin to free some space.",
    };
  }

  const fileId = crypto.randomUUID();
  const key = objectKey({
    organizationId: input.organizationId,
    ownerType: input.ownerType,
    fileId,
    name: input.name,
  });
  const uploadUrl = uploadLink(key, input.contentType);
  if (!uploadUrl) return { ok: false, error: "Attachments aren't set up yet." };
  // Pictures may also send a small preview, always WebP, to its own place.
  const previewUploadUrl = isImageType(input.contentType)
    ? uploadLink(previewKey(key), "image/webp")
    : null;

  const { error } = await admin.from("files").insert({
    id: fileId,
    organization_id: input.organizationId,
    uploaded_by: input.uploadedBy,
    owner_type: input.ownerType,
    owner_id: input.ownerId,
    object_key: key,
    name: input.name.trim().slice(0, 200),
    content_type: input.contentType,
    size_bytes: input.sizeBytes,
    status: "pending",
  });
  if (error) {
    console.error("[storage] Could not record the upload:", error.message);
    return { ok: false, error: "Couldn't start the upload. Try again." };
  }
  return {
    ok: true,
    fileId,
    uploadUrl,
    contentType: input.contentType,
    previewUploadUrl,
  };
}

/**
 * After the browser says the upload is done: look at what actually arrived.
 * An upload link cannot limit size by itself, so this is where a file that
 * is larger than allowed, or not there at all, is thrown away.
 */
export async function finishUpload(
  admin: AdminClient,
  fileId: string,
  uploadedBy: string,
  /** The browser says it also sent a small preview. */
  withPreview = false,
): Promise<{ ok: true; file: StoredFile } | { ok: false; error: string }> {
  const { data: row } = await admin
    .from("files")
    .select(`${COLUMNS}, object_key, status`)
    .eq("id", fileId)
    .eq("uploaded_by", uploadedBy)
    .maybeSingle();
  if (!row) return { ok: false, error: "That upload wasn't found." };
  if (row.status !== "pending")
    return { ok: true, file: toFile(row as unknown as Row) };

  const key = row.object_key as string;
  const [arrived, preview] = await Promise.all([
    headObject(key),
    withPreview && isImageType(row.content_type as string)
      ? headObject(previewKey(key))
      : Promise.resolve(null),
  ]);
  // A preview that is missing or too big is simply not used.
  const previewOk = Boolean(
    preview && preview.sizeBytes > 0 && preview.sizeBytes <= MAX_PREVIEW_BYTES,
  );
  if (preview && !previewOk) await deleteObject(previewKey(key));
  if (!arrived || arrived.sizeBytes <= 0) {
    return { ok: false, error: "The file didn't finish uploading. Try again." };
  }
  if (arrived.sizeBytes > MAX_FILE_BYTES) {
    await removeFiles(admin, [fileId]);
    return { ok: false, error: refusalMessage("too_big") };
  }
  const { data: updated, error } = await admin
    .from("files")
    .update({
      status: "uploaded",
      size_bytes: arrived.sizeBytes,
      has_preview: previewOk,
    })
    .eq("id", fileId)
    .select(COLUMNS)
    .single();
  if (error || !updated)
    return { ok: false, error: "Couldn't finish the upload. Try again." };
  return { ok: true, file: toFile(updated as unknown as Row) };
}

/**
 * Ties uploaded files to the thing they belong to, once it is saved. Only
 * files this person uploaded for this kind of thing are taken, so an id
 * copied from somewhere else attaches nothing.
 */
export async function attachFiles(
  admin: AdminClient,
  input: {
    fileIds: string[];
    ownerType: string;
    ownerId: string;
    uploadedBy: string;
    organizationId: string;
  },
): Promise<void> {
  if (input.fileIds.length === 0) return;
  const { error } = await admin
    .from("files")
    .update({
      status: "attached",
      owner_id: input.ownerId,
      attached_at: new Date().toISOString(),
    })
    .in("id", input.fileIds.slice(0, 50))
    .eq("uploaded_by", input.uploadedBy)
    .eq("organization_id", input.organizationId)
    .eq("owner_type", input.ownerType)
    .eq("status", "uploaded");
  if (error) console.error("[storage] Could not attach files:", error.message);
}

/** The files attached to some items of one kind, grouped by item. */
export async function listFilesFor(
  admin: AdminClient,
  ownerType: string,
  ownerIds: string[],
): Promise<Map<string, StoredFile[]>> {
  const grouped = new Map<string, StoredFile[]>();
  if (ownerIds.length === 0) return grouped;
  const { data, error } = await admin
    .from("files")
    .select(COLUMNS)
    .eq("owner_type", ownerType)
    .in("owner_id", ownerIds)
    .eq("status", "attached")
    .order("created_at", { ascending: true });
  // Before the files migration is run there is no table: no attachments, not an error page.
  if (error) return grouped;
  for (const row of (data ?? []) as unknown as Row[]) {
    const list = grouped.get(row.owner_id as string) ?? [];
    list.push(toFile(row));
    grouped.set(row.owner_id as string, list);
  }
  return grouped;
}

/**
 * Short-lived links to show pictures small, by file id. Only pictures get
 * one. The caller has checked the person may see what the files belong to.
 */
export async function previewLinksFor(
  admin: AdminClient,
  files: StoredFile[],
): Promise<Map<string, string>> {
  const links = new Map<string, string>();
  const pictures = files.filter((file) => isImageType(file.contentType));
  if (pictures.length === 0) return links;
  const { data } = await admin
    .from("files")
    .select("id, object_key, name, content_type, has_preview")
    .in(
      "id",
      pictures.map((file) => file.id),
    );
  for (const row of data ?? []) {
    // The small preview when there is one; the picture itself otherwise.
    const url = row.has_preview
      ? downloadLink(previewKey(row.object_key as string), {
          name: "preview.webp",
          contentType: "image/webp",
        })
      : downloadLink(row.object_key as string, {
          name: row.name as string,
          contentType: row.content_type as string,
        });
    if (url) links.set(row.id as string, url);
  }
  return links;
}

/** One file with what is needed to decide who may open it. */
export async function getFile(
  admin: AdminClient,
  fileId: string,
): Promise<
  | (StoredFile & { organizationId: string; status: string; objectKey: string })
  | null
> {
  const { data } = await admin
    .from("files")
    .select(`${COLUMNS}, organization_id, status, object_key`)
    .eq("id", fileId)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as Row & {
    organization_id: string;
    status: string;
    object_key: string;
  };
  return {
    ...toFile(row),
    organizationId: row.organization_id,
    status: row.status,
    objectKey: row.object_key,
  };
}

/** A short-lived link to open a file. The caller has checked the person may. */
export function linkToOpen(
  file: { objectKey: string; name: string; contentType: string },
  mode: "view" | "download" = "view",
): string | null {
  return downloadLink(file.objectKey, file, mode);
}

/**
 * Removes files: the object first, then the row. If the bucket cannot be
 * reached the row is marked "deleting" and the nightly job finishes it, so
 * a file is never left in the bucket with no record of it.
 */
export async function removeFiles(
  admin: AdminClient,
  fileIds: string[],
): Promise<void> {
  if (fileIds.length === 0) return;
  // Without the bucket's keys nothing can be deleted there: leave the records alone.
  if (!isStorageConfigured()) return;
  const { data: rows } = await admin
    .from("files")
    .select("id, object_key, has_preview")
    .in("id", fileIds);
  // Previews go first; a preview left behind would only cost a few KB.
  await Promise.all(
    (rows ?? [])
      .filter((row) => row.has_preview)
      .map((row) => deleteObject(previewKey(row.object_key as string))),
  );
  const gone: string[] = [];
  const stuck: string[] = [];
  await Promise.all(
    (rows ?? []).map(async (row) => {
      ((await deleteObject(row.object_key as string)) ? gone : stuck).push(
        row.id as string,
      );
    }),
  );
  if (gone.length > 0) await admin.from("files").delete().in("id", gone);
  if (stuck.length > 0)
    await admin.from("files").update({ status: "deleting" }).in("id", stuck);
}

/** Call when the thing files belong to is deleted for good. */
export async function deleteFilesFor(
  admin: AdminClient,
  ownerType: string,
  ownerIds: string[],
): Promise<void> {
  if (ownerIds.length === 0) return;
  const { data } = await admin
    .from("files")
    .select("id")
    .eq("owner_type", ownerType)
    .in("owner_id", ownerIds);
  await removeFiles(
    admin,
    (data ?? []).map((row) => row.id as string),
  );
}

/**
 * The nightly tidy-up: uploads that were never attached to anything, and
 * deletes that could not reach the bucket. Never throws.
 */
export async function cleanUpStorage(
  admin: AdminClient,
): Promise<{ removed: number } | null> {
  if (!isStorageConfigured()) return null;
  try {
    const cutoff = new Date(
      Date.now() - UNATTACHED_AFTER_HOURS * 60 * 60 * 1000,
    ).toISOString();
    const [{ data: stale }, { data: failed }] = await Promise.all([
      admin
        .from("files")
        .select("id")
        .in("status", ["pending", "uploaded"])
        .lt("created_at", cutoff)
        .limit(200),
      admin.from("files").select("id").eq("status", "deleting").limit(200),
    ]);
    const ids = [...(stale ?? []), ...(failed ?? [])].map(
      (row) => row.id as string,
    );
    await removeFiles(admin, ids);
    return { removed: ids.length };
  } catch (error) {
    console.error("[storage] Clean-up failed:", error);
    return null;
  }
}
