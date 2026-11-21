import {
  DOWNLOAD_LINK_SECONDS,
  LINK_WINDOW_SECONDS,
  UPLOAD_LINK_SECONDS,
  isViewableType,
  safeFileName,
} from "./rules";
import { presignUrl, type SigningKeys } from "./sigv4";

// The bucket. Server only: it reads the R2 keys. Everything else in the app
// goes through lib/storage/files.ts and never touches this directly.
//
// Without the four R2_ settings the app works exactly as before: storage
// reports "not set up" and nothing that needs it is offered.

interface Bucket {
  keys: SigningKeys;
  host: string;
  bucket: string;
}

function bucket(): Bucket | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const name = process.env.R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !name) return null;
  return {
    keys: { accessKeyId, secretAccessKey },
    host: `${accountId}.r2.cloudflarestorage.com`,
    bucket: name,
  };
}

/** True when the four R2_ settings are present. */
export function isStorageConfigured(): boolean {
  return bucket() !== null;
}

function sign(
  method: "GET" | "PUT" | "HEAD" | "DELETE",
  objectKey: string,
  expiresSeconds: number,
  extra: {
    query?: Record<string, string>;
    headers?: Record<string, string>;
    now?: Date;
  } = {},
): string | null {
  const target = bucket();
  if (!target) return null;
  return presignUrl(target.keys, {
    method,
    host: target.host,
    path: `/${target.bucket}/${objectKey}`,
    region: "auto",
    expiresSeconds,
    ...extra,
  });
}

/**
 * A link the browser can PUT one file to. The content type is part of the
 * signature, so the upload must be the type that was approved.
 */
export function uploadLink(
  objectKey: string,
  contentType: string,
): string | null {
  return sign("PUT", objectKey, UPLOAD_LINK_SECONDS, {
    headers: { "content-type": contentType },
  });
}

/**
 * A short-lived link to open one file. Pictures open in the browser;
 * everything else downloads, so a document is never run by the page.
 */
/**
 * A short-lived link to a file. "view" opens what the browser can show
 * (pictures, PDFs, text) in the page; everything else, and "download",
 * saves it under its name.
 */
export function downloadLink(
  objectKey: string,
  file: { name: string; contentType: string },
  mode: "view" | "download" = "view",
): string | null {
  const name = safeFileName(file.name);
  const inline = mode === "view" && isViewableType(file.contentType);
  const disposition = `${inline ? "inline" : "attachment"}; filename="${name}"`;
  // Signed as of the window's start, and valid for a full link's life after
  // the window ends: the same address for everyone in the window, never one
  // that expires in a moment.
  const windowMs = LINK_WINDOW_SECONDS * 1000;
  const start = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  return sign("GET", objectKey, DOWNLOAD_LINK_SECONDS + LINK_WINDOW_SECONDS, {
    now: start,
    query: {
      "response-content-disposition": disposition,
      "response-content-type": file.contentType,
      // The browser may keep its copy while the link lasts.
      "response-cache-control": `private, max-age=${DOWNLOAD_LINK_SECONDS}`,
    },
  });
}

const TIMEOUT_MS = 15_000;

async function call(url: string, init: RequestInit): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    console.error("[storage] Could not reach the bucket:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The object's real size and type once it has arrived. Null when it is not there. */
export async function headObject(
  objectKey: string,
): Promise<{ sizeBytes: number; contentType: string } | null> {
  const url = sign("HEAD", objectKey, 60);
  if (!url) return null;
  const response = await call(url, { method: "HEAD" });
  if (!response?.ok) return null;
  return {
    sizeBytes:
      Number.parseInt(response.headers.get("content-length") ?? "0", 10) || 0,
    contentType: response.headers.get("content-type") ?? "",
  };
}

/**
 * The first bytes of an object, to check what a file really is (a PDF
 * starts with %PDF, whatever its name says). Null when it is not there.
 */
export async function getObjectStart(objectKey: string, bytes = 16): Promise<Uint8Array | null> {
  const url = sign("GET", objectKey, 60);
  if (!url) return null;
  const response = await call(url, { method: "GET", headers: { range: `bytes=0-${bytes - 1}` } });
  if (!response || (response.status !== 206 && response.status !== 200)) return null;
  return new Uint8Array(await response.arrayBuffer()).slice(0, bytes);
}

/** Removes an object. True when it is gone (including when it was never there). */
export async function deleteObject(objectKey: string): Promise<boolean> {
  const url = sign("DELETE", objectKey, 60);
  if (!url) return false;
  const response = await call(url, { method: "DELETE" });
  return Boolean(response && (response.ok || response.status === 404));
}

/** Reads a whole object from the server, up to a size. Null when it is not there or too big. */
export async function getObjectBytes(objectKey: string, maxBytes: number): Promise<Uint8Array | null> {
  const url = sign("GET", objectKey, 60);
  if (!url) return null;
  const response = await call(url, { method: "GET" });
  if (!response?.ok) return null;
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.byteLength > maxBytes ? null : bytes;
}

/** Reads a small text object from the server. Null when it is not there. */
export async function getObjectText(objectKey: string): Promise<string | null> {
  const url = sign("GET", objectKey, 60);
  if (!url) return null;
  const response = await call(url, { method: "GET" });
  if (!response?.ok) return null;
  return response.text();
}

/** Writes an object from the server: saved exports, the nightly safety copy. */
export async function putObject(
  objectKey: string,
  body: Uint8Array | string,
  contentType: string,
): Promise<boolean> {
  const url = sign("PUT", objectKey, 120, {
    headers: { "content-type": contentType },
  });
  if (!url) return false;
  const response = await call(url, {
    method: "PUT",
    headers: { "content-type": contentType },
    body: body as BodyInit,
  });
  if (response && !response.ok)
    console.error("[storage] The bucket refused a write:", response.status);
  return Boolean(response?.ok);
}
