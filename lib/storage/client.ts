import { confirmFileUpload, requestFileUpload } from "@/lib/actions/files";
import { MAX_FILE_BYTES, checkUpload, isImageType, refusalMessage } from "@/lib/storage/rules";
import type { FileOwnerType } from "@/lib/storage/owners";
import type { StoredFile } from "@/lib/storage/files";

// Uploading from the browser, for any form that takes attachments:
//
//   const result = await uploadFile("task", taskId, file);
//   if (result.ok) attached.push(result.file);
//
// The file goes straight from the browser to the bucket; the server only
// approves it first and checks it afterwards.

/** Large pictures are scaled to this before upload: a phone screenshot becomes a few hundred KB. */
const MAX_IMAGE_EDGE = 1600;
const SHRINK_ABOVE_BYTES = 400 * 1024;

/** Scales a large PNG or JPEG down and saves it as WebP. Returns the original on any problem. */
async function shrinkImage(file: File): Promise<File> {
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size < SHRINK_ABOVE_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.(png|jpe?g)$/i, ".webp"), { type: "image/webp" });
  } catch {
    return file;
  }
}

export async function uploadFile(
  ownerType: FileOwnerType,
  ownerId: string | null,
  original: File,
  /** `keepOriginal`: store pictures as given (scans of documents must stay readable). */
  options: { keepOriginal?: boolean } = {},
): Promise<{ ok: true; file: StoredFile } | { ok: false; error: string }> {
  const file = isImageType(original.type) && !options.keepOriginal ? await shrinkImage(original) : original;
  // The same check the server makes, first, so a wrong file fails at once.
  const refusal = checkUpload({ name: file.name, contentType: file.type, sizeBytes: file.size });
  if (refusal) return { ok: false, error: refusalMessage(refusal) };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: refusalMessage("too_big") };

  const started = await requestFileUpload({
    ownerType,
    ownerId,
    name: file.name,
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (!started.ok) return started;

  try {
    const response = await fetch(started.uploadUrl, {
      method: "PUT",
      headers: { "content-type": started.contentType },
      body: file,
    });
    if (!response.ok) return { ok: false, error: "The upload didn't go through. Try again." };
  } catch {
    return { ok: false, error: "The upload didn't go through. Check your connection and try again." };
  }
  return confirmFileUpload(started.fileId);
}
