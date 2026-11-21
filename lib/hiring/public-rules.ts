import { MB } from "@/lib/storage/rules";
import type { Question } from "./schema";

// Rules for the public apply form (careers site -> Dossier). Pure, so
// scripts/check-rules.ts checks them on every push.

/** Applications one address may start in an hour. */
export const STARTS_PER_IP_PER_HOUR = 6;
/** Files one application may send. */
export const MAX_APPLY_FILES = 2;
export const MAX_APPLY_FILE_BYTES = 10 * MB;
/** How long after "start" an application can still be finished. */
export const DRAFT_MINUTES = 30;
/** The same email or phone applying again to the same opening within this many days is told it was already received. */
export const REPEAT_DAYS = 30;
/** How old a signed request may be. */
export const SIGNATURE_MAX_AGE_SECONDS = 300;
/** Largest request body the public endpoints read. */
export const MAX_BODY_BYTES = 64 * 1024;

/** What applicants may upload: CVs and portfolios, nothing that can run code. */
export const PUBLIC_FILE_TYPES: Record<string, { extensions: string[]; magic: "pdf" | "zip" | "png" | "jpeg" }> = {
  "application/pdf": { extensions: ["pdf"], magic: "pdf" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { extensions: ["docx"], magic: "zip" },
  "image/png": { extensions: ["png"], magic: "png" },
  "image/jpeg": { extensions: ["jpg", "jpeg"], magic: "jpeg" },
};

/** What a file really is, from its first bytes. */
export function sniff(bytes: Uint8Array): "pdf" | "zip" | "png" | "jpeg" | null {
  const at = (index: number) => bytes[index];
  if (bytes.length >= 4 && at(0) === 0x25 && at(1) === 0x50 && at(2) === 0x44 && at(3) === 0x46) return "pdf";
  if (bytes.length >= 4 && at(0) === 0x50 && at(1) === 0x4b && at(2) === 0x03 && at(3) === 0x04) return "zip";
  if (bytes.length >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a)
    return "png";
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "jpeg";
  return null;
}

/** True when the bytes are what the file claimed to be. */
export function bytesMatchType(contentType: string, bytes: Uint8Array): boolean {
  const expected = PUBLIC_FILE_TYPES[contentType]?.magic;
  return Boolean(expected && sniff(bytes) === expected);
}

/** Null when the file may be sent; otherwise why not. */
export function checkPublicFile(file: { name: string; contentType: string; sizeBytes: number }): string | null {
  const type = PUBLIC_FILE_TYPES[file.contentType];
  if (!type) return "Upload a PDF, Word (.docx), JPG or PNG file.";
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!type.extensions.includes(extension)) return "The file's name doesn't match what it is. Rename it and try again.";
  if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) return "That file is empty.";
  if (file.sizeBytes > MAX_APPLY_FILE_BYTES) return "Files can be up to 10 MB.";
  return null;
}

/** A question as applicants see it: no must-have rules or internal roles. */
export interface PublicQuestion {
  id: string;
  label: string;
  help?: string;
  type: Question["type"];
  options?: string[];
  required: boolean;
  showIf?: { questionId: string; values: string[] };
}

export function publicQuestion(question: Question): PublicQuestion {
  return {
    id: question.id,
    label: question.label,
    ...(question.help ? { help: question.help } : {}),
    type: question.type,
    ...(question.options ? { options: question.options } : {}),
    required: question.required,
    ...(question.showIf ? { showIf: question.showIf } : {}),
  };
}

/** True when a signed request's time is recent and not in the future (a minute of clock drift allowed). */
export function isFreshTimestamp(seconds: number, nowMs: number): boolean {
  if (!Number.isFinite(seconds)) return false;
  const age = nowMs / 1000 - seconds;
  return age <= SIGNATURE_MAX_AGE_SECONDS && age >= -60;
}

/** What a signature covers: when, how, where, and the exact body. */
export function signedPayload(timestamp: string, method: string, path: string, body: string): string {
  return `${timestamp}.${method.toUpperCase()}.${path}.${body}`;
}
