import { getObjectBytes } from "@/lib/storage/r2";
import type { createAdminClient } from "@/lib/supabase/admin";
import { sniff } from "./public-rules";
import type { Question } from "./schema";
import { cleanCvText, directDownloadUrl, findCv, type CvStatus } from "./cv-text";

// Reads an applicant's CV into text with Inoma's CV reader (a small service
// on our own server: RESUME_PARSER_URL, key in RESUME_PARSER_KEY). It reads
// PDFs, scans, Word files and pictures. The text is saved on the
// application, so a CV is read once, not on every review.
//
// When it runs: after a new application arrives (in the background), and
// for older or imported applicants when someone presses Parse CV or AI
// review on their page. Never in bulk. Server only.

type Admin = ReturnType<typeof createAdminClient>;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const READ_TIMEOUT_MS = 45_000;
const FETCH_TIMEOUT_MS = 20_000;

const TYPES: Record<string, { contentType: string; extension: string }> = {
  pdf: { contentType: "application/pdf", extension: "pdf" },
  zip: { contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: "docx" },
  png: { contentType: "image/png", extension: "png" },
  jpeg: { contentType: "image/jpeg", extension: "jpg" },
};

export function isCvReaderConfigured(): boolean {
  return Boolean(process.env.RESUME_PARSER_URL?.trim() && process.env.RESUME_PARSER_KEY?.trim());
}

export type CvReadResult = { status: CvStatus; text: string | null; error: string | null } | { status: "none" };

async function withTimeout(url: string, init: RequestInit, ms: number): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store", redirect: init.redirect ?? "follow" });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** A shared link's file (Drive, Dropbox), checked to be a CV-type file. */
async function fetchLink(link: string): Promise<{ bytes: Uint8Array } | { error: string; status: CvStatus }> {
  const url = directDownloadUrl(link);
  if (!url) return { status: "unreadable", error: "Only Google Drive and Dropbox links can be read. Download the CV and add it to their files." };
  const response = await withTimeout(url, { method: "GET" }, FETCH_TIMEOUT_MS);
  if (!response) return { status: "failed", error: "The link didn't answer. Try again." };
  if (!response.ok) return { status: "unreadable", error: "The link isn't shared publicly, so the CV can't be opened." };
  if (Number(response.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) return { status: "unreadable", error: "The CV is over 10 MB." };
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_FILE_BYTES) return { status: "unreadable", error: "The CV is over 10 MB." };
  // A sign-in page or "can't scan for viruses" page instead of the file.
  if (!sniff(bytes)) return { status: "unreadable", error: "The link isn't shared publicly (or isn't a PDF, Word file or picture), so the CV can't be opened." };
  return { bytes };
}

/** Sends the file to the CV reader and returns its tidied text. */
async function parse(bytes: Uint8Array): Promise<{ text: string } | { error: string; status: CvStatus }> {
  const kind = sniff(bytes);
  const type = kind ? TYPES[kind] : null;
  if (!type) return { status: "unreadable", error: "The CV isn't a PDF, Word file or picture." };
  const form = new FormData();
  form.append("file", new Blob([bytes as BlobPart], { type: type.contentType }), `cv.${type.extension}`);
  const response = await withTimeout(
    process.env.RESUME_PARSER_URL!.trim(),
    { method: "POST", headers: { "x-api-key": process.env.RESUME_PARSER_KEY!.trim() }, body: form },
    READ_TIMEOUT_MS,
  );
  if (!response) return { status: "failed", error: "The CV parser didn't answer in time. Try again." };
  if (!response.ok) {
    console.error("[cv] The CV reader answered", response.status);
    return { status: "failed", error: response.status === 401 || response.status === 403 ? "The CV parser refused the key. Check RESUME_PARSER_KEY." : "The CV parser couldn't parse this file. Try again." };
  }
  const data = (await response.json().catch(() => null)) as { resume_text?: unknown } | null;
  const text = typeof data?.resume_text === "string" ? cleanCvText(data.resume_text) : "";
  return { text };
}

/**
 * Reads one application's CV and saves the outcome. Returns "none" when
 * the application has no CV. The caller has checked who's asking.
 */
export async function readApplicationCv(admin: Admin, orgId: string, applicationId: string): Promise<CvReadResult> {
  if (!isCvReaderConfigured()) return { status: "failed", text: null, error: "The CV parser isn't set up: add RESUME_PARSER_URL and RESUME_PARSER_KEY." };
  const { data: app } = await admin
    .from("hiring_applications")
    .select("id, answers, version:hiring_form_versions(questions)")
    .eq("id", applicationId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!app) return { status: "none" };
  const { data: files } = await admin
    .from("files")
    .select("id, name, object_key, size_bytes")
    .eq("owner_type", "application")
    .eq("owner_id", applicationId)
    .eq("status", "attached");
  const questions = (app.version as { questions?: unknown } | null)?.questions;
  const source = findCv(Array.isArray(questions) ? (questions as Question[]) : [], (app.answers as Record<string, unknown> | null) ?? {}, (files ?? []).map((file) => ({ id: file.id as string, name: file.name as string })));
  if (!source) return { status: "none" };

  let outcome: { text: string } | { error: string; status: CvStatus };
  if (source.kind === "file") {
    const file = (files ?? []).find((item) => item.id === source.fileId);
    if (!file) outcome = { status: "unreadable", error: "The CV file is missing." };
    else if (Number(file.size_bytes) > MAX_FILE_BYTES) outcome = { status: "unreadable", error: "The CV is over 10 MB." };
    else {
      const bytes = await getObjectBytes(file.object_key as string, MAX_FILE_BYTES);
      outcome = bytes ? await parse(bytes) : { status: "failed", error: "The CV couldn't be fetched from storage. Try again." };
    }
  } else {
    const fetched = await fetchLink(source.url);
    outcome = "bytes" in fetched ? await parse(fetched.bytes) : fetched;
  }

  const result: CvReadResult =
    "text" in outcome
      ? outcome.text
        ? { status: "ok", text: outcome.text, error: null }
        : { status: "empty", text: null, error: "The CV parser found no text in this file." }
      : { status: outcome.status, text: null, error: outcome.error.slice(0, 300) };
  let save = admin
    .from("hiring_applications")
    .update({ cv_text: result.text, cv_status: result.status, cv_error: result.error, cv_read_at: new Date().toISOString() })
    .eq("id", applicationId)
    .eq("organization_id", orgId);
  // A passing hiccup (the reader or link didn't answer) doesn't wipe a CV that was read before.
  if (result.status === "failed") save = save.or("cv_status.is.null,cv_status.neq.ok");
  await save;
  return result;
}
