"use server";

import { revalidatePath } from "next/cache";
import { REVIEW_SYSTEM, applicationAsText, readReview, type ApplicantReview } from "@/lib/ai/applicant-review";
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
  "id, full_name, city, expected_salary, expected_salary_max, start_when, position_type, answers, cv_text, cv_status, opening:hiring_openings!inner(title, work_type, description, ai_guide), version:hiring_form_versions(questions)";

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
  opening: { title: string; work_type: string; description: string | null; ai_guide: string | null };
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
  const text = applicationAsText({
    roleTitle: app.opening.title,
    workType: app.opening.work_type === "remote" ? "remote" : "onsite",
    description: app.opening.description,
    guide: app.opening.ai_guide,
    positionType: isPositionType(app.position_type) ? app.position_type : null,
    city: app.city,
    salary: salaryRange(toNumber(app.expected_salary), toNumber(app.expected_salary_max)) ?? (typeof answers.expected_salary === "string" ? answers.expected_salary.slice(0, 120) : null),
    startWhen: app.start_when,
    questions: Array.isArray(app.version?.questions) ? (app.version!.questions as Question[]) : [],
    answers,
    cvText: app.cv_status === "ok" && app.cv_text ? cvForReview(app.cv_text, app.full_name) : null,
  });
  const result = await runModel({ system: REVIEW_SYSTEM, user: text, maxTokens: 500 });
  if (!result.ok) return { id: app.id, name: app.full_name, review: null, error: result.error, tokens: null, quota: isQuotaError(result.error) };
  const parsed = readReview(result.reply.text);
  return {
    id: app.id,
    name: app.full_name,
    review: parsed,
    error: parsed ? null : "The reply couldn't be read as a review.",
    tokens: (result.reply.tokensIn ?? 0) + (result.reply.tokensOut ?? 0) || null,
    quota: false,
  };
}

async function save(ctx: Ctx, outcome: ReviewOutcome, model: string) {
  if (!outcome.review) return;
  await ctx.admin
    .from("hiring_applications")
    .update({
      ai_score: outcome.review.score,
      ai_recommendation: outcome.review.recommendation,
      ai_summary: { summary: outcome.review.summary, strengths: outcome.review.strengths, concerns: outcome.review.concerns, model, reviewedAt: new Date().toISOString() },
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
  // CV that failed stays failed until someone presses Read again.
  if ((data as unknown as AppForReview).cv_status === null && isCvReaderConfigured()) {
    const read = await readApplicationCv(ctx.admin, ctx.orgId, applicationId);
    if (read.status !== "none") ({ data } = await load());
  }
  if (!data) return { ok: false, error: "Applicant not found." };
  const outcome = await review(data as unknown as AppForReview);
  if (!outcome.review) return { ok: false, error: outcome.quota ? "Today's free AI allowance is used up. Try again tomorrow." : (outcome.error ?? "The review didn't work. Try again.") };
  await save(ctx, outcome, MODEL());
  revalidatePath(`/hiring/applicants/${applicationId}`);
  return { ok: true, review: outcome.review };
}

/** Reads (or reads again) one applicant's CV into text. Our own CV reader, not Workers AI. */
export async function readApplicantCv(applicationId: string): Promise<Result<{ status: CvStatus | "none"; error: string | null }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!isCvReaderConfigured()) return { ok: false, error: "The CV reader isn't set up: add RESUME_PARSER_URL and RESUME_PARSER_KEY." };
  if (!UUID.test(applicationId)) return { ok: false, error: "Applicant not found." };
  const read = await readApplicationCv(ctx.admin, ctx.orgId, applicationId);
  revalidatePath(`/hiring/applicants/${applicationId}`);
  if (read.status === "none") return { ok: true, status: "none", error: "They didn't send a CV." };
  return { ok: true, status: read.status, error: read.error };
}
