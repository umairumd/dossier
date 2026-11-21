import { answerText, safeHref, type Question } from "./schema";

// Finding an applicant's CV and tidying the text the CV reader returns.
// Pure (no database, no network), so scripts/check-rules.ts checks it.
// The reading itself is lib/hiring/cv-reader.ts.

export type CvStatus = "ok" | "empty" | "failed" | "unreadable";

/** Kept with the application; longer CVs are cut here. */
export const MAX_CV_CHARS = 40_000;
/** What the AI review reads: the top of a CV holds what matters. */
export const CV_PROMPT_CHARS = 7_000;

export type CvSource = { kind: "file"; fileId: string } | { kind: "link"; url: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CV_LABEL = /\b(resume|résumé|cv|curriculum)\b/i;

/**
 * Where the CV is: the form's CV upload (or any upload whose question
 * mentions a CV), then a file an admin added whose name says CV, then
 * (imports) a CV link. Null when there is none.
 */
export function findCv(
  questions: Question[],
  answers: Record<string, unknown>,
  addedFiles: { id: string; name: string }[] = [],
): CvSource | null {
  const fileAnswer = (question: Question) => {
    const value = answers[question.id];
    return typeof value === "string" && UUID.test(value) ? value : null;
  };
  const uploads = questions.filter((question) => question.type === "file");
  const cvUpload = uploads.find((question) => question.id === "cv" && fileAnswer(question)) ?? uploads.find((question) => CV_LABEL.test(question.label) && fileAnswer(question));
  if (cvUpload) return { kind: "file", fileId: fileAnswer(cvUpload)! };
  if (typeof answers.cv === "string" && UUID.test(answers.cv)) return { kind: "file", fileId: answers.cv };

  // A CV an admin added (say, downloaded from a private Drive link) wins over the link.
  const named = addedFiles.find((file) => CV_LABEL.test(file.name.replace(/[_\-.]+/g, " ")));
  if (named) return { kind: "file", fileId: named.id };

  const linkQuestion = questions.find((question) => (question.id === "cv" || CV_LABEL.test(question.label)) && question.type !== "file" && safeHref(answerText(answers[question.id])));
  const link = safeHref(answerText(answers.cv)) ?? (linkQuestion ? safeHref(answerText(answers[linkQuestion.id])) : null);
  if (link) return { kind: "link", url: link };
  return null;
}

/**
 * The address that downloads a shared file, for the links people paste
 * (Google Drive, Dropbox). Null for anything else: the server only fetches
 * from these, never from an address an applicant could point anywhere.
 */
export function directDownloadUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "drive.google.com" || host === "docs.google.com") {
    const id = url.pathname.match(/\/(?:file\/)?d\/([\w-]{10,})/)?.[1] ?? url.searchParams.get("id");
    if (!id || !/^[\w-]{10,}$/.test(id)) return null;
    // A Google Doc is exported as PDF; a Drive file is downloaded as it is.
    if (host === "docs.google.com" && url.pathname.startsWith("/document/")) return `https://docs.google.com/document/d/${id}/export?format=pdf`;
    return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  if (host === "www.dropbox.com" || host === "dropbox.com") {
    url.searchParams.delete("dl");
    url.searchParams.set("dl", "1");
    return url.toString();
  }
  return null;
}

/** The reader's text, tidied: no stray spaces, at most one blank line in a row, cut to size. */
export function cleanCvText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_CV_CHARS);
}

/**
 * The CV as the AI review reads it: contact details taken out (the review
 * is about what they've done, not who they are) and cut to size.
 */
export function cvForReview(text: string, fullName: string | null): string {
  // A CV's first line is usually the name, often spelled differently from the
  // form ("SILVANUS DANIEL" for "Silvanus Scheden"): those words go too.
  const lines = text.split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  const heading = first >= 0 ? lines[first].trim() : "";
  const looksLikeName = /^[\p{L}][\p{L}.' -]{1,48}$/u.test(heading) && heading.split(/\s+/).length <= 4;
  const names = [...(fullName ?? "").split(/\s+/), ...(looksLikeName ? heading.split(/\s+/) : [])].filter((word) => word.replace(/\./g, "").length >= 3);
  let shown = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    // A phone number has ten or more digits; "2021 - 2023" doesn't.
    .replace(/\+?\d[\d \t().-]{8,}\d/g, (match) => (match.replace(/\D/g, "").length >= 10 ? "[phone]" : match))
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]");
  for (const part of new Set(names.map((word) => word.toLowerCase()))) {
    shown = shown.replace(new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "[name]");
  }
  return shown.length > CV_PROMPT_CHARS ? `${shown.slice(0, CV_PROMPT_CHARS)}\n[…the rest of the CV is cut]` : shown;
}

export const CV_STATUS_LABEL: Record<CvStatus, string> = {
  ok: "Parsed CV",
  empty: "No text found in CV",
  failed: "Couldn't parse CV",
  unreadable: "Can't open CV",
};
