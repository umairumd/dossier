import { confirmFileUpload, requestFileUpload } from "@/lib/actions/files";
import {
  MAX_FILE_BYTES,
  MAX_PREVIEW_BYTES,
  PREVIEW_EDGE,
  checkUpload,
  isImageType,
  refusalMessage,
} from "@/lib/storage/rules";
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
  if (
    !["image/png", "image/jpeg"].includes(file.type) ||
    file.size < SHRINK_ABOVE_BYTES
  )
    return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.85),
    );
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.(png|jpe?g)$/i, ".webp"), {
      type: "image/webp",
    });
  } catch {
    return file;
  }
}

export async function uploadFile(
  ownerType: FileOwnerType,
  ownerId: string | null,
  original: File,
  /**
   * `keepOriginal`: store pictures as given (scans of documents must stay readable).
   * `onProgress`: called with 0 to 1 as the file goes up.
   */
  options: {
    keepOriginal?: boolean;
    onProgress?: (fraction: number) => void;
  } = {},
): Promise<{ ok: true; file: StoredFile } | { ok: false; error: string }> {
  const file =
    isImageType(original.type) && !options.keepOriginal
      ? await shrinkImage(original)
      : original;
  // The same check the server makes, first, so a wrong file fails at once.
  const refusal = checkUpload({
    name: file.name,
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (refusal) return { ok: false, error: refusalMessage(refusal) };
  if (file.size > MAX_FILE_BYTES)
    return { ok: false, error: refusalMessage("too_big") };

  const started = await requestFileUpload({
    ownerType,
    ownerId,
    name: file.name,
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (!started.ok) return started;

  const sent = await putWithProgress(
    started.uploadUrl,
    started.contentType,
    file,
    options.onProgress,
  );
  if (sent !== "ok") {
    return {
      ok: false,
      error:
        sent === "network"
          ? "The upload didn't go through. Check your connection and try again."
          : "The upload didn't go through. Try again.",
    };
  }
  // The small preview: a few KB, sent after the picture. If anything goes
  // wrong with it the picture is still fine, just shown without one.
  let withPreview = false;
  if (started.previewUploadUrl) {
    const preview = await makePreview(file);
    if (preview)
      withPreview =
        (await putWithProgress(
          started.previewUploadUrl,
          "image/webp",
          preview,
        )) === "ok";
  }
  return confirmFileUpload(started.fileId, withPreview);
}

/** A small WebP of a picture, for lists and for the viewer while the picture loads. */
async function makePreview(file: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      PREVIEW_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.7),
    );
    return blob && blob.size <= MAX_PREVIEW_BYTES ? blob : null;
  } catch {
    return null;
  }
}

/**
 * Sends the file to its upload link. XMLHttpRequest rather than fetch,
 * because only it reports how much has been sent.
 */
function putWithProgress(
  url: string,
  contentType: string,
  file: Blob,
  onProgress?: (fraction: number) => void,
): Promise<"ok" | "refused" | "network"> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("content-type", contentType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress?.(Math.min(1, event.loaded / event.total));
    };
    request.onload = () => {
      onProgress?.(1);
      resolve(request.status >= 200 && request.status < 300 ? "ok" : "refused");
    };
    request.onerror = () => resolve("network");
    request.onabort = () => resolve("network");
    request.send(file);
  });
}
