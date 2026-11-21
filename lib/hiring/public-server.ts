import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { sendMail } from "@/lib/email/mailer";
import { getStorageUsage, removeFiles } from "@/lib/storage/files";
import { getObjectStart, headObject, isStorageConfigured, uploadLink } from "@/lib/storage/r2";
import { fitsUnderLimit, objectKey } from "@/lib/storage/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DRAFT_MINUTES,
  MAX_APPLY_FILES,
  MAX_APPLY_FILE_BYTES,
  REPEAT_DAYS,
  STARTS_PER_IP_PER_HOUR,
  bytesMatchType,
  checkPublicFile,
  isFreshTimestamp,
  publicQuestion,
  signedPayload,
  type PublicQuestion,
} from "./public-rules";
import { isPositionType, phoneKey, standardColumns, validateAnswers, type PositionType, type Question } from "./schema";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { normalizeSite, siteImageSrc, type SiteSettings } from "./site";
import { isCvReaderConfigured, readApplicationCv } from "./cv-reader";

// The public side of hiring: what the careers site may ask Dossier.
// Server only. Every request must be signed by the careers site's server
// (HIRING_PUBLIC_SECRET), and "start" also needs a passed Cloudflare
// Turnstile check. Nothing here can read an application back.

type AdminClient = ReturnType<typeof createAdminClient>;
export type PublicResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; fields?: Record<string, string>; status?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERIC = "Something went wrong. Please try again in a minute.";

function secret(): string | null {
  const value = process.env.HIRING_PUBLIC_SECRET ?? "";
  return value.length >= 32 ? value : null;
}

/** The organization the careers site hires for. */
function organizationId(): string | null {
  const value = (process.env.HIRING_ORGANIZATION_ID ?? "").trim();
  return UUID.test(value) ? value : null;
}

/** True when the request was signed by the careers site within the last few minutes. */
export function verifySignature(request: Request, path: string, body: string): boolean {
  const key = secret();
  if (!key) return false;
  const timestamp = request.headers.get("x-careers-timestamp") ?? "";
  const signature = request.headers.get("x-careers-signature") ?? "";
  if (!/^\d{9,11}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature)) return false;
  if (!isFreshTimestamp(Number(timestamp), Date.now())) return false;
  const expected = createHmac("sha256", key).update(signedPayload(timestamp, request.method, path, body)).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** A salted hash of the applicant's address: enough to count, never the address itself. */
function ipHash(ip: string): string {
  return createHash("sha256").update(`${secret() ?? ""}:${ip.trim().slice(0, 64)}`).digest("hex");
}

async function passedTurnstile(token: string, ip: string): Promise<boolean> {
  const key = process.env.TURNSTILE_SECRET_KEY;
  if (!key || !token || token.length > 4096) return false;
  try {
    const body = new URLSearchParams({ secret: key, response: token });
    if (ip) body.set("remoteip", ip);
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

export interface PublicOpening {
  slug: string;
  title: string;
  workType: "onsite" | "remote";
  positionTypes: PositionType[];
  description: string | null;
  closesOn: string | null;
  status: "open" | "paused";
  questions: PublicQuestion[];
}

/** Openings taking applications (and paused ones, so their page can say so). */
export async function listPublicOpenings(): Promise<PublicResult<{ organization: string | null; openings: PublicOpening[]; site: SiteSettings }>> {
  const orgId = organizationId();
  if (!orgId) return { ok: false, error: GENERIC, status: 503 };
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data, error }, { data: org }, { data: siteRow }] = await Promise.all([
    admin
      .from("hiring_openings")
      .select("slug, title, work_type, position_types, description, closes_on, status, version:hiring_form_versions!hiring_openings_current_version_fkey(questions)")
      .eq("organization_id", orgId)
      .in("status", ["open", "paused"])
      .not("current_version_id", "is", null)
      .order("title"),
    admin.from("organizations").select("name").eq("id", orgId).maybeSingle(),
    admin.from("hiring_site").select("settings").eq("organization_id", orgId).maybeSingle(),
  ]);
  if (error) return { ok: false, error: GENERIC, status: 503 };
  const openings = ((data ?? []) as unknown as {
    slug: string;
    title: string;
    work_type: string;
    position_types: string[];
    description: string | null;
    closes_on: string | null;
    status: "open" | "paused";
    version: { questions: Question[] } | null;
  }[])
    .filter((row) => row.version && (!row.closes_on || row.closes_on >= today))
    .map((row) => ({
      slug: row.slug,
      title: row.title,
      workType: row.work_type === "remote" ? ("remote" as const) : ("onsite" as const),
      positionTypes: (row.position_types ?? []).filter(isPositionType),
      description: row.description,
      closesOn: row.closes_on,
      status: row.status,
      questions: (row.version?.questions ?? []).map(publicQuestion),
    }));
  // The look and words, already checked: the site trusts these as given.
  const site = normalizeSite(siteRow?.settings ?? {});
  // Uploaded logos become full addresses the site can show as they are.
  const base = getSiteUrl();
  site.logoUrl = siteImageSrc(site.logoUrl, base);
  site.logoOnLightUrl = siteImageSrc(site.logoOnLightUrl, base);
  return { ok: true, organization: (org?.name as string | undefined) ?? null, openings, site };
}

async function openOpening(admin: AdminClient, orgId: string, slug: string) {
  if (typeof slug !== "string" || !/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const { data } = await admin
    .from("hiring_openings")
    .select("id, title, status, closes_on, position_types, current_version_id, version:hiring_form_versions!hiring_openings_current_version_fkey(id, questions)")
    .eq("organization_id", orgId)
    .eq("slug", slug)
    .maybeSingle();
  const row = data as unknown as {
    id: string;
    title: string;
    status: string;
    closes_on: string | null;
    position_types: string[];
    version: { id: string; questions: Question[] } | null;
  } | null;
  if (!row || row.status !== "open" || !row.version) return null;
  if (row.closes_on && row.closes_on < new Date().toISOString().slice(0, 10)) return null;
  return row;
}

export interface StartInput {
  slug: string;
  turnstileToken: string;
  ip: string;
  files: { questionId: string; name: string; contentType: string; sizeBytes: number }[];
}

/** Step one: spam test, limits, and an upload link for each file. */
export async function startApplication(input: StartInput): Promise<PublicResult<{ draftId: string; uploads: { questionId: string; url: string; contentType: string }[] }>> {
  const orgId = organizationId();
  if (!orgId) return { ok: false, error: GENERIC, status: 503 };
  const admin = createAdminClient();
  const opening = await openOpening(admin, orgId, input?.slug);
  if (!opening || !opening.version) return { ok: false, error: "This role isn't taking applications right now.", status: 404 };

  const ip = typeof input.ip === "string" ? input.ip : "";
  const hash = ipHash(ip);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("hiring_apply_drafts").select("id", { count: "exact", head: true }).eq("ip_hash", hash).gte("created_at", hourAgo);
  if ((count ?? 0) >= STARTS_PER_IP_PER_HOUR) return { ok: false, error: "Too many attempts from this connection. Please try again in an hour.", status: 429 };
  if (!(await passedTurnstile(String(input.turnstileToken ?? ""), ip))) return { ok: false, error: "Please complete the check that you're human, then submit again.", status: 400 };

  const fileQuestions = new Set(opening.version.questions.filter((question) => question.type === "file").map((question) => question.id));
  const files = (Array.isArray(input.files) ? input.files : []).slice(0, MAX_APPLY_FILES + 1);
  if (files.length > MAX_APPLY_FILES) return { ok: false, error: `Send up to ${MAX_APPLY_FILES} files.`, status: 400 };
  const fields: Record<string, string> = {};
  const usedQuestions = new Set<string>();
  for (const file of files) {
    if (!fileQuestions.has(file?.questionId) || usedQuestions.has(file.questionId)) return { ok: false, error: "The form changed. Reload the page and try again.", status: 400 };
    usedQuestions.add(file.questionId);
    const problem = checkPublicFile({ name: String(file.name ?? ""), contentType: String(file.contentType ?? ""), sizeBytes: Number(file.sizeBytes) });
    if (problem) fields[file.questionId] = problem;
  }
  if (Object.keys(fields).length) return { ok: false, error: "Check the files you chose.", fields, status: 400 };
  if (files.length && !isStorageConfigured()) return { ok: false, error: GENERIC, status: 503 };
  if (files.length) {
    const usage = await getStorageUsage(admin, orgId);
    const total = files.reduce((sum, file) => sum + Number(file.sizeBytes), 0);
    if (!usage || !fitsUnderLimit(usage.usedBytes, total, usage.limitBytes)) return { ok: false, error: GENERIC, status: 503 };
  }

  const uploads: { questionId: string; url: string; contentType: string }[] = [];
  const records: Record<string, unknown>[] = [];
  const links: { questionId: string; fileId: string }[] = [];
  for (const file of files) {
    const fileId = crypto.randomUUID();
    const key = objectKey({ organizationId: orgId, ownerType: "application", fileId, name: file.name });
    const url = uploadLink(key, file.contentType);
    if (!url) return { ok: false, error: GENERIC, status: 503 };
    records.push({
      id: fileId,
      organization_id: orgId,
      uploaded_by: null,
      owner_type: "application",
      owner_id: null,
      object_key: key,
      name: String(file.name).trim().slice(0, 200),
      content_type: file.contentType,
      size_bytes: Number(file.sizeBytes),
      status: "pending",
    });
    uploads.push({ questionId: file.questionId, url, contentType: file.contentType });
    links.push({ questionId: file.questionId, fileId });
  }
  if (records.length) {
    const { error } = await admin.from("files").insert(records);
    if (error) return { ok: false, error: GENERIC, status: 503 };
  }
  // Old drafts are only needed for a day.
  await admin.from("hiring_apply_drafts").delete().lt("created_at", new Date(Date.now() - 2 * 86400_000).toISOString());
  const { data: draft, error } = await admin
    .from("hiring_apply_drafts")
    .insert({ organization_id: orgId, opening_id: opening.id, form_version_id: opening.version.id, files: links, ip_hash: hash })
    .select("id")
    .single();
  if (error || !draft) return { ok: false, error: GENERIC, status: 503 };
  return { ok: true, draftId: draft.id as string, uploads };
}

export interface FinishInput {
  draftId: string;
  answers: Record<string, unknown>;
  positionType: string | null;
  /** A hidden field people never see; bots fill it in. */
  website?: string;
  /** From the link they came by: ?source=linkedin and ?campaign=nov-internships. */
  source?: string | null;
  campaign?: string | null;
}

/** A link setting, kept to short plain words: "linkedin", "nov-internships". */
function linkTag(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.toLowerCase().replace(/[^a-z0-9 _-]/g, "").trim().slice(0, max);
  return clean || null;
}

/** Step two: check every answer and file, then save the application. */
export async function finishApplication(input: FinishInput): Promise<PublicResult<{ duplicate?: boolean }>> {
  const orgId = organizationId();
  if (!orgId) return { ok: false, error: GENERIC, status: 503 };
  if (!UUID.test(String(input?.draftId ?? ""))) return { ok: false, error: "Please submit the form again.", status: 400 };
  const admin = createAdminClient();
  const { data: draftRow } = await admin
    .from("hiring_apply_drafts")
    .select("id, opening_id, form_version_id, files, ip_hash, created_at, used_at")
    .eq("id", input.draftId)
    .eq("organization_id", orgId)
    .maybeSingle();
  const draft = draftRow as { id: string; opening_id: string; form_version_id: string; files: { questionId: string; fileId: string }[]; ip_hash: string; created_at: string; used_at: string | null } | null;
  if (!draft || draft.used_at) return { ok: false, error: "Please submit the form again.", status: 400 };
  if (Date.now() - Date.parse(draft.created_at) > DRAFT_MINUTES * 60_000) return { ok: false, error: "The form timed out. Please submit it again.", status: 400 };
  const fileIds = draft.files.map((file) => file.fileId);
  const discard = async () => {
    await admin.from("hiring_apply_drafts").update({ used_at: new Date().toISOString() }).eq("id", draft.id);
    if (fileIds.length) await removeFiles(admin, fileIds);
  };

  // The honeypot: quietly accept, save nothing.
  if (typeof input.website === "string" && input.website.trim()) {
    await discard();
    return { ok: true };
  }

  const [{ data: opening }, { data: version }] = await Promise.all([
    admin.from("hiring_openings").select("id, title, status, position_types").eq("id", draft.opening_id).maybeSingle(),
    admin.from("hiring_form_versions").select("questions").eq("id", draft.form_version_id).maybeSingle(),
  ]);
  if (!opening || opening.status !== "open" || !version) {
    await discard();
    return { ok: false, error: "This role isn't taking applications right now.", status: 404 };
  }
  const questions = version.questions as Question[];

  const raw = input.answers && typeof input.answers === "object" && !Array.isArray(input.answers) ? input.answers : {};
  const checked = validateAnswers(questions, raw);
  const fields: Record<string, string> = checked.ok ? {} : { ...checked.errors };
  for (const question of questions.filter((item) => item.type === "file" && item.required)) {
    if (!draft.files.some((file) => file.questionId === question.id)) fields[question.id] = "Attach a file.";
  }
  const offered = ((opening.position_types as string[]) ?? []).filter(isPositionType);
  const asked = questions.some((question) => question.id === "position_type");
  let positionType: PositionType | null = offered.length === 1 ? offered[0] : null;
  if (asked) {
    positionType = checked.ok ? standardColumns(checked.answers).position_type : null;
  } else if (offered.length > 1) {
    if (isPositionType(input.positionType) && offered.includes(input.positionType)) positionType = input.positionType;
    else fields.position_type = "Choose one.";
  }
  if (!checked.ok || Object.keys(fields).length) return { ok: false, error: "Check the highlighted answers.", fields, status: 400 };

  // Every file must have arrived, be within size, and really be what it claimed.
  if (fileIds.length) {
    const { data: fileRows } = await admin.from("files").select("id, object_key, content_type, status").in("id", fileIds);
    for (const link of draft.files) {
      const row = (fileRows ?? []).find((item) => item.id === link.fileId);
      const head = row ? await headObject(row.object_key as string) : null;
      const start = head && head.sizeBytes > 0 && head.sizeBytes <= MAX_APPLY_FILE_BYTES ? await getObjectStart(row!.object_key as string) : null;
      if (!row || !head || !start || !bytesMatchType(row.content_type as string, start)) {
        await discard();
        return {
          ok: false,
          error: "One of the files didn't upload properly or isn't a real PDF, Word, JPG or PNG file. Please choose it again and resubmit.",
          fields: { [link.questionId]: "Choose this file again." },
          status: 400,
        };
      }
      await admin.from("files").update({ status: "uploaded", size_bytes: head.sizeBytes }).eq("id", link.fileId);
    }
  }

  // Each file question's answer is the file it received, so the applicant's page can show which file answers what.
  for (const link of draft.files) checked.answers[link.questionId] = link.fileId;
  const columns = standardColumns(checked.answers);
  // Where they came from: their own answer first, then the link's ?source=.
  const source = linkTag(input.source, 40);
  if (!columns.channel && source) columns.channel = source[0].toUpperCase() + source.slice(1);
  // The same person applying again to the same role within a month: thank them, keep the first one.
  const since = new Date(Date.now() - REPEAT_DAYS * 86400_000).toISOString();
  const { data: recent } = await admin
    .from("hiring_applications")
    .select("email, phone")
    .eq("opening_id", opening.id)
    .gte("submitted_at", since)
    .limit(5000);
  const phone = phoneKey(columns.phone);
  if ((recent ?? []).some((row) => (columns.email && row.email === columns.email) || (phone && phoneKey(row.phone as string | null) === phone))) {
    await discard();
    return { ok: true, duplicate: true };
  }

  const { data: saved, error } = await admin
    .from("hiring_applications")
    .insert({
      organization_id: orgId,
      opening_id: opening.id,
      form_version_id: draft.form_version_id,
      source: "form",
      source_ref: `form:${draft.id}`,
      ...columns,
      position_type: columns.position_type ?? positionType,
      answers: checked.answers,
      must_have_failures: checked.failures,
      ip_hash: draft.ip_hash,
      campaign: linkTag(input.campaign, 60),
    })
    .select("id")
    .single();
  if (error || !saved) {
    console.error("[hiring] Could not save an application:", error?.message);
    return { ok: false, error: GENERIC, status: 503 };
  }
  const applicationId = saved.id as string;
  await Promise.all([
    admin.from("hiring_apply_drafts").update({ used_at: new Date().toISOString() }).eq("id", draft.id),
    fileIds.length
      ? admin
          .from("files")
          .update({ status: "attached", owner_id: applicationId, attached_at: new Date().toISOString() })
          .in("id", fileIds)
          .eq("owner_type", "application")
      : Promise.resolve(),
    admin.from("hiring_activity").insert({ organization_id: orgId, application_id: applicationId, kind: "applied" }),
  ]);
  // The CV is read into text in the background (our own CV reader, not AI), ready for the review.
  if (fileIds.length && isCvReaderConfigured()) after(() => readApplicationCv(admin, orgId, applicationId).then(() => undefined, (error) => console.error("[cv] Reading a new CV failed:", error)));
  if (columns.email) {
    const email = columns.email;
    after(() => sendMail("application_received", { email, name: columns.full_name }, { role: opening.title as string, applicationId }, { organizationId: orgId }));
  }
  return { ok: true };
}
