// What may be stored, and how much. Pure, so scripts/check-rules.ts checks
// it on every push. These limits are what keep storage from becoming a bill:
// change them here and nowhere else.

export const MB = 1024 * 1024;
export const GB = 1024 * MB;

/** The largest single file. */
export const MAX_FILE_BYTES = 10 * MB;
/**
 * Everything one organization may store, unless STORAGE_ORG_LIMIT_GB says
 * otherwise. R2 is free up to 10 GB; the last 1 GB is left for what the
 * system itself stores (safety copies, saved exports), so attachments alone
 * can never push the bucket into paid use.
 */
export const DEFAULT_ORG_LIMIT_BYTES = 9 * GB;
/** Upload links one person may ask for in an hour. */
export const UPLOADS_PER_HOUR = 40;
/** Uploads that were never attached to anything are removed after this long. */
export const UNATTACHED_AFTER_HOURS = 24;
/** How long an upload link works. */
export const UPLOAD_LINK_SECONDS = 10 * 60;
/** How long a link to open a file works, at least. */
export const DOWNLOAD_LINK_SECONDS = 5 * 60;
/**
 * Links to open a file are signed as of the start of a window of this
 * length, so everyone asking for the same file in the same few minutes gets
 * the same address, and the browser can reuse its copy instead of
 * downloading the file again.
 */
export const LINK_WINDOW_SECONDS = 5 * 60;

/** Pictures also get a small preview at upload: its longest side, and its largest size. */
export const PREVIEW_EDGE = 400;
export const MAX_PREVIEW_BYTES = 300 * 1024;

/** Where a picture's small preview lives: beside the picture. */
export function previewKey(objectKey: string): string {
  return `${objectKey}.preview.webp`;
}

/**
 * The kinds of file people can attach: pictures, PDFs, Office documents and
 * plain text. No video or audio (they fill a bucket fastest), and nothing a
 * browser would run (HTML, SVG, scripts, archives, programs).
 */
export const ALLOWED_TYPES: Record<
  string,
  { extensions: string[]; image?: boolean }
> = {
  "image/png": { extensions: ["png"], image: true },
  "image/jpeg": { extensions: ["jpg", "jpeg"], image: true },
  "image/webp": { extensions: ["webp"], image: true },
  "image/gif": { extensions: ["gif"], image: true },
  "application/pdf": { extensions: ["pdf"] },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    extensions: ["docx"],
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    extensions: ["xlsx"],
  },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    extensions: ["pptx"],
  },
  "application/msword": { extensions: ["doc"] },
  "application/vnd.ms-excel": { extensions: ["xls"] },
  "application/vnd.ms-powerpoint": { extensions: ["ppt"] },
  "text/plain": { extensions: ["txt"] },
  "text/csv": { extensions: ["csv"] },
};

export function isImageType(contentType: string): boolean {
  return ALLOWED_TYPES[contentType]?.image === true;
}

/**
 * Kinds a browser shows by itself: pictures, PDFs and plain text. Word,
 * Excel and PowerPoint files can only be downloaded; showing them in the
 * page would mean sending them to an outside viewer.
 */
export function isViewableType(contentType: string): boolean {
  return (
    isImageType(contentType) ||
    contentType === "application/pdf" ||
    contentType === "text/plain" ||
    contentType === "text/csv"
  );
}

/**
 * A file name that is safe in a bucket key and a download header: letters,
 * digits, dot, dash and underscore, at most 80 characters, extension kept.
 */
export function safeFileName(name: string): string {
  // Only the last part of a path: a name cannot point outside its folder.
  const base = (
    name
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .split(/[\\/]/)
      .pop() ?? ""
  ).trim();
  const dot = base.lastIndexOf(".");
  const hasExtension = dot >= 0 && dot < base.length - 1;
  const stem = (hasExtension ? base.slice(0, dot) : base)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 70);
  const extension = hasExtension
    ? base
        .slice(dot + 1)
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 8)
        .toLowerCase()
    : "";
  return `${stem || "file"}${extension ? `.${extension}` : ""}`;
}

export type UploadRefusal = "empty" | "too_big" | "type" | "extension" | "name";

const REFUSAL_COPY: Record<UploadRefusal, string> = {
  empty: "That file is empty.",
  too_big: `Files can be up to ${MAX_FILE_BYTES / MB} MB.`,
  type: "That kind of file can't be attached. Use an image, a PDF, a Word, Excel or PowerPoint file, or plain text.",
  extension:
    "The file's name doesn't match what it is. Rename it and try again.",
  name: "Give the file a name.",
};

export function refusalMessage(reason: UploadRefusal): string {
  return REFUSAL_COPY[reason];
}

/** Null when the file may be uploaded; otherwise why not. */
export function checkUpload(file: {
  name: string;
  contentType: string;
  sizeBytes: number;
}): UploadRefusal | null {
  if (!file.name.trim()) return "name";
  if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) return "empty";
  if (file.sizeBytes > MAX_FILE_BYTES) return "too_big";
  const allowed = ALLOWED_TYPES[file.contentType];
  if (!allowed) return "type";
  // A PDF must be called .pdf: stops a program being passed off as a picture.
  const extension = file.name.includes(".")
    ? file.name.split(".").pop()!.toLowerCase()
    : "";
  if (!allowed.extensions.includes(extension)) return "extension";
  return null;
}

/** The organization's limit in bytes, from STORAGE_ORG_LIMIT_GB or the default. */
export function orgLimitBytes(setting: string | undefined): number {
  const parsed = Number.parseFloat(setting ?? "");
  return Number.isFinite(parsed) && parsed > 0
    ? Math.round(parsed * GB)
    : DEFAULT_ORG_LIMIT_BYTES;
}

/** True when another file of this size still fits under the organization's limit. */
export function fitsUnderLimit(
  usedBytes: number,
  sizeBytes: number,
  limitBytes: number,
): boolean {
  return usedBytes + sizeBytes <= limitBytes;
}

/**
 * Where a file lives in the bucket. Grouped by organization and by what it
 * belongs to, so one organization's files, or one kind, can be found,
 * counted or removed together.
 */
export function objectKey(parts: {
  organizationId: string;
  ownerType: string;
  fileId: string;
  name: string;
  now?: Date;
}): string {
  const now = parts.now ?? new Date();
  const month = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `org/${parts.organizationId}/${parts.ownerType}/${month}/${parts.fileId}/${safeFileName(parts.name)}`;
}

/** "3.2 MB", "840 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= GB)
    return `${(bytes / GB).toFixed(bytes >= 10 * GB ? 0 : 1)} GB`;
  if (bytes >= MB)
    return `${(bytes / MB).toFixed(bytes >= 10 * MB ? 0 : 1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

// --- Keeping storage under control ------------------------------------------
//
// The rules for when space runs short (Activity > Files):
//
//   1. Nothing a person attached is ever deleted automatically. Only an
//      owner or admin removes files, on the Files page, and it is recorded
//      in Activity with who did it.
//   2. At 80% the owners are emailed once; at 95% once more. Each level is
//      sent at most once a month.
//   3. At 100% new uploads stop with a message. Everything already stored
//      keeps working.
//   4. Uploads that were never attached do not count for long: they are
//      removed after a day.

/** Owners are told when this much of the limit is used. */
export const STORAGE_WARN_AT = 0.8;
/** And again here, when there is very little room left. */
export const STORAGE_CRITICAL_AT = 0.95;
/** Most files an owner or admin can remove in one go. */
export const MAX_REMOVE_AT_ONCE = 100;
/** Most files the Files page lists, largest first. */
export const FILE_LIST_LIMIT = 500;

export type StorageLevel = "ok" | "warning" | "critical" | "full";

export function storageLevel(
  usedBytes: number,
  limitBytes: number,
): StorageLevel {
  if (limitBytes <= 0) return "full";
  const share = usedBytes / limitBytes;
  if (share >= 1) return "full";
  if (share >= STORAGE_CRITICAL_AT) return "critical";
  if (share >= STORAGE_WARN_AT) return "warning";
  return "ok";
}

/** Whole percent used, never above 100. */
export function percentUsed(usedBytes: number, limitBytes: number): number {
  if (limitBytes <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((usedBytes / limitBytes) * 100)));
}

export type FileKind =
  "image" | "pdf" | "document" | "sheet" | "slides" | "text";

export function fileKind(contentType: string): FileKind {
  if (contentType.startsWith("image/")) return "image";
  if (contentType === "application/pdf") return "pdf";
  if (
    contentType.includes("spreadsheet") ||
    contentType.includes("excel") ||
    contentType === "text/csv"
  )
    return "sheet";
  if (
    contentType.includes("presentation") ||
    contentType.includes("powerpoint")
  )
    return "slides";
  if (contentType.startsWith("text/")) return "text";
  return "document";
}

/** What a file belongs to, in words. Unknown kinds still get a readable name. */
export const OWNER_LABELS: Record<string, string> = {
  task: "Tasks",
  report: "Daily reports",
  notice: "Announcements",
  handbook_doc: "Handbook",
  staff_document: "Staff documents",
  application: "Applicant CVs",
  careers_site: "Careers site pictures",
};

export function ownerLabel(ownerType: string): string {
  return (
    OWNER_LABELS[ownerType] ??
    ownerType.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase())
  );
}

// --- Free up space -----------------------------------------------------------
//
// A clean-up removes files in bulk by rule instead of one by one:
//
//   keep the last N months   everything uploaded before that goes
//   only files over a size   so the big ones go and the small ones stay
//
// At least one of the two must be set: "any age, any size" would be "delete
// everything", and that is never one click. Handbook files and staff
// documents are left alone by every clean-up, because they are not dated
// work: a page needs its pictures, and a contract is kept, for as long as
// the page or the person is there. They can still be removed by hand.

/** "Keep the last ..." choices, in months. 0 means no age rule. */
export const KEEP_MONTHS_OPTIONS = [1, 2, 3, 6, 12] as const;
/** "Only files over ..." choices. 0 means any size. */
export const MIN_SIZE_OPTIONS = [0, 1 * MB, 5 * MB] as const;
/** Kinds of file a clean-up never touches. */
export const KEPT_FROM_CLEANUP = ["handbook_doc", "staff_document", "application", "careers_site"];
/** Most files one clean-up run removes; the page says when more are left. */
export const CLEANUP_RUN_LIMIT = 500;

export interface CleanupRule {
  /** Keep files from the last this many months; 0 for no age rule. */
  keepMonths: number;
  /** Only files at least this big; 0 for any size. */
  minBytes: number;
}

/** A rule the page offers, or null when it would be "everything" or is made up. */
export function checkCleanupRule(rule: {
  keepMonths: unknown;
  minBytes: unknown;
}): CleanupRule | null {
  const keepMonths = Number(rule.keepMonths);
  const minBytes = Number(rule.minBytes);
  const monthsOk =
    keepMonths === 0 ||
    (KEEP_MONTHS_OPTIONS as readonly number[]).includes(keepMonths);
  const sizeOk = (MIN_SIZE_OPTIONS as readonly number[]).includes(minBytes);
  if (!monthsOk || !sizeOk) return null;
  if (keepMonths === 0 && minBytes === 0) return null;
  return { keepMonths, minBytes };
}

/** Files uploaded before this moment are older than the months being kept. Null for no age rule. */
export function cleanupCutoff(
  keepMonths: number,
  now = new Date(),
): Date | null {
  if (keepMonths <= 0) return null;
  const cutoff = new Date(now);
  const day = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - keepMonths);
  // Mar 31 minus one month is Feb 28, not Mar 3.
  const lastDay = new Date(
    Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0),
  ).getUTCDate();
  cutoff.setUTCDate(Math.min(day, lastDay));
  return cutoff;
}

/** "1 month" / "3 months". */
export function monthsLabel(months: number): string {
  return months === 1 ? "1 month" : `${months} months`;
}

/** The rule in words: "older than 3 months, over 5 MB". */
export function cleanupRuleLabel(rule: CleanupRule): string {
  return [
    rule.keepMonths > 0 ? `older than ${monthsLabel(rule.keepMonths)}` : null,
    rule.minBytes > 0 ? `larger than ${formatBytes(rule.minBytes)}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

// --- Staff documents ---------------------------------------------------------
//
// Contracts, IDs and the like, kept on a person's profile. Only owners and
// admins can add, see, open or remove them: not the person's manager, and
// not the person. They are stored as given (pictures are not shrunk, so a
// scan stays readable), never removed by a clean-up, and deleted with the
// person when the person is deleted for good.

export const STAFF_DOCUMENT_LABELS = [
  "Contract",
  "Offer letter",
  "ID",
  "Certificate",
  "Bank details",
  "Other",
] as const;

export const MAX_STAFF_DOCUMENTS = 30;
/** Files one announcement or notice can carry. */
export const MAX_NOTICE_FILES = 5;

export function isStaffDocumentLabel(
  value: unknown,
): value is (typeof STAFF_DOCUMENT_LABELS)[number] {
  return (
    typeof value === "string" &&
    (STAFF_DOCUMENT_LABELS as readonly string[]).includes(value)
  );
}
