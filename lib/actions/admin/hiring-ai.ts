"use server";

import { revalidatePath } from "next/cache";
import { REVIEW_SYSTEM, REVIEW_VERSION, applicationAsText, levelFor, readReview, type ApplicantReview } from "@/lib/ai/applicant-review";
import { BRIEF_INSTRUCTIONS, briefSourceText, isBriefEmpty, normalizeBrief, readBrief, type RoleBrief } from "@/lib/ai/role-brief";
import { isAiConfigured, isQuotaError, runModel } from "@/lib/ai/cloudflare";
import { isCvReaderConfigured, readApplicationCv } from "@/lib/hiring/cv-reader";
import { cvForReview, type CvStatus } from "@/lib/hiring/cv-text";
import { salaryRange } from "@/lib/hiring/format";
import { isPositionType, type Question } from "@/lib/hiring/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";

// AI reviews of applicants, on Cloudflare Workers AI (lib/ai/cloudflare.ts).
// Owners and admins only, one applicant at a time, only when someone presses
// the button on their page: nothing runs in bulk or on its own, so the free
// daily allowance can't be used up by accident. The CV is read first if it
// hasn't been (our own CV reader, not Workers AI), and goes into the review.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type AdminClient = ReturnType<typeof createAdminClient>;
type Ctx = { admin: AdminClient; orgId: string; userId: string };

const NOT_ALLOWED = "Only owners and admins can manage hiring.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function context(): Promise<Ctx | null> {
  try {
    const user = await requireAdminUser();
    const me = await getCurrentProfile();
    if (!me?.organization_id) return null;
    return { admin: createAdminClient(), orgId: me.organization_id, userId: user.id };
  } catch {
    return null;
  }
}

const APP_COLUMNS =
  "id, full_name, city, expected_salary, expected_salary_max, start_when, position_type, answers, cv_text, cv_status, opening:hiring_openings!inner(title, work_type, description, ai_guide, ai_brief, ai_brief_updated_at), version:hiring_form_versions(questions)";

type AppForReview = {
  id: string;
  full_name: string;
  city: string | null;
  expected_salary: number | string | null;
  expected_salary_max: number | string | null;
  start_when: string | null;
  position_type: string | null;
  answers: Record<string, unknown> | null;
  cv_text: string | null;
  cv_status: CvStatus | null;
  opening: { title: string; work_type: string; description: string | null; ai_guide: string | null; ai_brief: unknown; ai_brief_updated_at: string | null };
  version: { questions: unknown } | null;
};

interface ReviewOutcome {
  id: string;
  name: string;
  review: ApplicantReview | null;
  error: string | null;
  tokens: number | null;
}

async function review(app: AppForReview): Promise<ReviewOutcome & { quota: boolean }> {
  const answers = app.answers ?? {};
  const toNumber = (value: number | string | null) => (value === null ? null : Number(value));
  const brief = app.opening.ai_brief ? normalizeBrief(app.opening.ai_brief) : null;
  const input = {
    roleTitle: app.opening.title,
    workType: app.opening.work_type === "remote" ? ("remote" as const) : ("onsite" as const),
    description: app.opening.description,
    guide: app.opening.ai_guide,
    brief: isBriefEmpty(brief) ? null : brief,
    positionType: isPositionType(app.position_type) ? app.position_type : null,
    city: app.city,
    salary: salaryRange(toNumber(app.expected_salary), toNumber(app.expected_salary_max)) ?? (typeof answers.expected_salary === "string" ? answers.expected_salary.slice(0, 120) : null),
    startWhen: app.start_when,
    questions: Array.isArray(app.version?.questions) ? (app.version!.questions as Question[]) : [],
    answers,
    cvText: app.cv_status === "ok" && app.cv_text ? cvForReview(app.cv_text, app.full_name) : null,
  };
  const level = levelFor(input);
  const text = applicationAsText(input);
  // One retry when the reply isn't readable JSON: models occasionally wrap or cut it.
  let last = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await runModel({ system: REVIEW_SYSTEM, user: text, maxTokens: 1100 });
    if (!result.ok) return { id: app.id, name: app.full_name, review: null, error: result.error, tokens: null, quota: isQuotaError(result.error) };
    last = result.reply.text;
    const parsed = readReview(last, level);
    if (parsed) return { id: app.id, name: app.full_name, review: parsed, error: null, tokens: (result.reply.tokensIn ?? 0) + (result.reply.tokensOut ?? 0) || null, quota: false };
  }
  console.error("[hiring-ai] Unreadable review reply:", last.slice(0, 300));
  return { id: app.id, name: app.full_name, review: null, error: "The reply couldn't be read as a review. Try again.", tokens: null, quota: false };
}

async function save(ctx: Ctx, outcome: ReviewOutcome, model: string, extra: { briefAt: string | null; cvUsed: boolean }) {
  if (!outcome.review) return;
  const { score, recommendation, ...rest } = outcome.review;
  await ctx.admin
    .from("hiring_applications")
    .update({
      ai_score: score,
      ai_recommendation: recommendation,
      ai_summary: { ...rest, model, version: REVIEW_VERSION, briefAt: extra.briefAt, cvUsed: extra.cvUsed, reviewedAt: new Date().toISOString() },
    })
    .eq("id", outcome.id)
    .eq("organization_id", ctx.orgId);
}

const MODEL = () => process.env.CF_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** Reviews one applicant now (or again) and saves it. */
export async function reviewApplicant(applicationId: string): Promise<Result<{ review: ApplicantReview }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!isAiConfigured()) return { ok: false, error: "Workers AI isn't set up: add CF_AI_TOKEN to the environment." };
  if (!UUID.test(applicationId)) return { ok: false, error: "Applicant not found." };
  const load = () => ctx.admin.from("hiring_applications").select(APP_COLUMNS).eq("id", applicationId).eq("organization_id", ctx.orgId).maybeSingle();
  let { data } = await load();
  if (!data) return { ok: false, error: "Applicant not found." };
  // Never read (an older or imported applicant): read the CV now, once. A
  // CV that failed stays failed until someone presses Parse CV again.
  if ((data as unknown as AppForReview).cv_status === null && isCvReaderConfigured()) {
    const read = await readApplicationCv(ctx.admin, ctx.orgId, applicationId);
    if (read.status !== "none") ({ data } = await load());
  }
  if (!data) return { ok: false, error: "Applicant not found." };
  const app = data as unknown as AppForReview;
  const outcome = await review(app);
  if (!outcome.review) return { ok: false, error: outcome.quota ? "Today's free AI allowance is used up. Try again tomorrow." : (outcome.error ?? "The review didn't work. Try again.") };
  await save(ctx, outcome, MODEL(), { briefAt: app.opening.ai_brief ? app.opening.ai_brief_updated_at : null, cvUsed: app.cv_status === "ok" && !!app.cv_text });
  revalidatePath(`/hiring/applicants/${applicationId}`);
  return { ok: true, review: outcome.review };
}

/** Reads (or reads again) one applicant's CV into text. Our own CV reader, not Workers AI. */
export async function readApplicantCv(applicationId: string): Promise<Result<{ status: CvStatus | "none"; error: string | null }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!isCvReaderConfigured()) return { ok: false, error: "The CV parser isn't set up: add RESUME_PARSER_URL and RESUME_PARSER_KEY." };
  if (!UUID.test(applicationId)) return { ok: false, error: "Applicant not found." };
  const read = await readApplicationCv(ctx.admin, ctx.orgId, applicationId);
  revalidatePath(`/hiring/applicants/${applicationId}`);
  if (read.status === "none") return { ok: true, status: "none", error: "They didn't send a CV." };
  return { ok: true, status: read.status, error: read.error };
}

// ---- Role briefs: what the review judges against ----

/** The Handbook's job descriptions and SOPs, to write a role's brief from. */
export async function listBriefDocs(): Promise<Result<{ docs: { id: string; kind: string; title: string; designation: string | null }[] }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const { data } = await ctx.admin
    .from("handbook_docs")
    .select("id, kind, title, jd_designation")
    .eq("organization_id", ctx.orgId)
    .in("kind", ["jd", "sop", "guide"])
    .is("archived_at", null)
    .gt("version", 0)
    .order("kind")
    .order("title");
  return { ok: true, docs: (data ?? []).map((doc) => ({ id: doc.id as string, kind: doc.kind as string, title: doc.title as string, designation: (doc.jd_designation as string | null) ?? null })) };
}

/**
 * Writes a draft brief for a role from its details and the chosen Handbook
 * documents. One AI call, only when someone presses Generate; nothing is
 * saved until they save it.
 */
export async function generateRoleBrief(openingId: string, docIds: string[]): Promise<Result<{ brief: RoleBrief }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!isAiConfigured()) return { ok: false, error: "Workers AI isn't set up: add CF_AI_TOKEN to the environment." };
  if (!UUID.test(openingId)) return { ok: false, error: "Role not found." };
  const ids = (Array.isArray(docIds) ? docIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 8);
  const [{ data: opening }, { data: docs }] = await Promise.all([
    ctx.admin.from("hiring_openings").select("title, work_type, position_types, description, ai_guide").eq("id", openingId).eq("organization_id", ctx.orgId).maybeSingle(),
    ids.length
      ? ctx.admin.from("handbook_docs").select("id, kind, title, body_md").eq("organization_id", ctx.orgId).in("id", ids).is("archived_at", null)
      : Promise.resolve({ data: [] as { id: string; kind: string; title: string; body_md: string }[] }),
  ]);
  if (!opening) return { ok: false, error: "Role not found." };
  const text = briefSourceText({
    title: opening.title as string,
    workType: opening.work_type === "remote" ? "remote" : "onsite",
    positionTypes: ((opening.position_types as string[] | null) ?? []).map((type) => (isPositionType(type) ? type.replace("_", "-") : type)),
    description: (opening.description as string | null) ?? null,
    notes: (opening.ai_guide as string | null) ?? null,
    // In the order chosen: the JD first if it was picked first.
    docs: ids.map((id) => (docs ?? []).find((doc) => doc.id === id)).filter(Boolean).map((doc) => ({ kind: doc!.kind as string, title: doc!.title as string, body: (doc!.body_md as string) ?? "" })),
  });
  const result = await runModel({ system: BRIEF_INSTRUCTIONS, user: text, maxTokens: 900 });
  if (!result.ok) return { ok: false, error: isQuotaError(result.error) ? "Today's free AI allowance is used up. Try again tomorrow." : result.error };
  const brief = readBrief(result.reply.text);
  if (!brief) return { ok: false, error: "The reply couldn't be read as a brief. Try again." };
  return { ok: true, brief };
}

/** Saves a role's brief (and the documents it came from). */
export async function saveRoleBrief(openingId: string, input: unknown, docIds: string[]): Promise<Result<{ brief: RoleBrief; updatedAt: string }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!UUID.test(openingId)) return { ok: false, error: "Role not found." };
  const brief = normalizeBrief(input);
  const updatedAt = new Date().toISOString();
  const { error } = await ctx.admin
    .from("hiring_openings")
    .update({
      ai_brief: isBriefEmpty(brief) ? null : brief,
      ai_brief_updated_at: isBriefEmpty(brief) ? null : updatedAt,
      ai_brief_updated_by: ctx.userId,
      ai_doc_ids: (Array.isArray(docIds) ? docIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 8),
    })
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't save the brief. Try again." };
  revalidatePath(`/hiring/${openingId}`);
  return { ok: true, brief, updatedAt };
}
