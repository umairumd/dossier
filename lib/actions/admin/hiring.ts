"use server";

import { revalidatePath } from "next/cache";
import { attachFiles, deleteFilesFor, removeFiles } from "@/lib/storage/files";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import { MORE_PAGE, getApplication, getApplications } from "@/lib/supabase/queries/admin/hiring";
import type { ApplicationDetail, ApplicationRow } from "@/lib/hiring/types";
import { imageFileId, normalizeSite, type SiteSettings } from "@/lib/hiring/site";
import {
  LIMITS,
  OPENING_STATUSES,
  answerText,
  isPositionType,
  isSlug,
  isStage,
  mustHaveFailures,
  normalizeQuestions,
  phoneKey,
  positionTypeLabel,
  slugify,
  stageLabel,
  standardColumns,
  toCsv,
  type OpeningStatus,
  type PositionType,
  type Question,
} from "@/lib/hiring/schema";
import { MAX_IMPORT_ROWS, type ImportedApplication } from "@/lib/hiring/import";
import {
  roleOwnQuestions,
  SHARED_SETS,
  composeForm,
  defaultSharedSets,
  isSectionKey,
  isSharedSetKey,
  splitCombinedQuestions,
  toLiveQuestion,
  type SharedSet,
} from "@/lib/hiring/compose";


// Manage > Hiring, write side. Owners and admins only: every action checks
// that first and only touches rows of their own organization.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type AdminClient = ReturnType<typeof createAdminClient>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_ALLOWED = "Only owners and admins can manage hiring.";
const MAX_BULK = 500;

async function context(): Promise<{ admin: AdminClient; orgId: string; userId: string } | null> {
  try {
    const user = await requireAdminUser();
    const me = await getCurrentProfile();
    if (!me?.organization_id) return null;
    return { admin: createAdminClient(), orgId: me.organization_id, userId: user.id };
  } catch {
    return null;
  }
}

function ids(input: unknown, max = MAX_BULK): string[] {
  return [...new Set((Array.isArray(input) ? input : []).filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, max);
}

function refresh(openingId?: string, applicationId?: string) {
  revalidatePath("/hiring");
  if (openingId) revalidatePath(`/hiring/${openingId}`);
  if (applicationId) revalidatePath(`/hiring/applicants/${applicationId}`);
}

async function ownOpening(ctx: { admin: AdminClient; orgId: string }, openingId: string) {
  if (!UUID.test(openingId)) return null;
  const { data } = await ctx.admin
    .from("hiring_openings")
    .select("id, status, draft_questions, current_version_id, title, position_types, shared_sets")
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  return data as {
    id: string;
    status: OpeningStatus;
    draft_questions: unknown;
    current_version_id: string | null;
    title: string;
    position_types: string[] | null;
    shared_sets: string[] | null;
  } | null;
}

/** The organization's shared question sets, with the defaults for any not saved yet. */
async function sharedSetsOf(ctx: { admin: AdminClient; orgId: string }): Promise<SharedSet[]> {
  const { data } = await ctx.admin.from("hiring_question_sets").select("key, title, questions").eq("organization_id", ctx.orgId);
  const saved = new Map((data ?? []).map((row) => [row.key as string, row]));
  return defaultSharedSets().map((fallback) => {
    const row = saved.get(fallback.key);
    return row ? { key: fallback.key, title: row.title as string, questions: (row.questions as Question[]) ?? [] } : fallback;
  });
}

/** Saves one shared set. Every role's form picks it up at its next publish. */
export async function saveSharedSet(key: string, title: string, questions: unknown): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!isSharedSetKey(key)) return { ok: false, error: "Unknown question set." };
  const name = String(title ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || SHARED_SETS.find((set) => set.key === key)!.title;
  const checked = normalizeQuestions(questions);
  if (!checked.ok) return { ok: false, error: checked.error };
  if (checked.questions.some((question) => question.id === "position_type" || question.id === "applied_role")) {
    return { ok: false, error: "Position type is asked automatically for roles that take more than one." };
  }
  const { error } = await ctx.admin
    .from("hiring_question_sets")
    .upsert({ organization_id: ctx.orgId, key, title: name, questions: checked.questions, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: "Couldn't save the questions. Try again." };
  revalidatePath("/hiring", "layout");
  return { ok: true };
}

function roleFormOf(opening: { title: string; position_types: string[] | null; shared_sets: string[] | null }, questions: Question[]) {
  return {
    title: opening.title,
    positionTypes: (opening.position_types ?? []).filter(isPositionType),
    sharedSets: opening.shared_sets ?? [],
    questions,
  };
}

async function freeSlug(admin: AdminClient, orgId: string, wanted: string, exceptId?: string): Promise<string> {
  const base = slugify(wanted) || "opening";
  const { data } = await admin.from("hiring_openings").select("id, slug").eq("organization_id", orgId).like("slug", `${base}%`);
  const taken = new Set((data ?? []).filter((row) => row.id !== exceptId).map((row) => row.slug as string));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 500; n += 1) {
    const slug = `${base.slice(0, 55)}-${n}`;
    if (!taken.has(slug)) return slug;
  }
  return `${base.slice(0, 40)}-${crypto.randomUUID().slice(0, 8)}`;
}

function positionTypesFrom(input: unknown): PositionType[] {
  const list = (Array.isArray(input) ? input : []).filter(isPositionType);
  return list.length ? [...new Set(list)] : ["full_time"];
}

export async function createOpening(input: { title: string; workType: string; positionTypes: string[] }): Promise<Result<{ id: string }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const title = String(input?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!title) return { ok: false, error: "Give the role a name." };
  const slug = await freeSlug(ctx.admin, ctx.orgId, title);
  const { data, error } = await ctx.admin
    .from("hiring_openings")
    .insert({
      organization_id: ctx.orgId,
      title,
      slug,
      work_type: input?.workType === "remote" ? "remote" : "onsite",
      position_types: positionTypesFrom(input?.positionTypes),
      // The basics come from the shared sets; a new role starts with no questions of its own.
      draft_questions: [],
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't create the opening. Try again." };
  refresh();
  return { ok: true, id: data.id as string };
}

export async function updateOpening(
  openingId: string,
  input: {
    title: string;
    slug: string;
    workType: string;
    positionTypes: string[];
    description: string;
    closesOn: string | null;
    aiGuide: string;
    sharedSets?: string[];
  },
): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!(await ownOpening(ctx, openingId))) return { ok: false, error: "Role not found." };
  const title = String(input?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!title) return { ok: false, error: "Give the role a name." };
  const slug = String(input?.slug ?? "").trim().toLowerCase();
  if (!isSlug(slug)) return { ok: false, error: "The link can use lowercase letters, numbers and dashes." };
  const { data: clash } = await ctx.admin
    .from("hiring_openings")
    .select("id")
    .eq("organization_id", ctx.orgId)
    .eq("slug", slug)
    .neq("id", openingId)
    .maybeSingle();
  if (clash) return { ok: false, error: "Another role already uses that link." };
  const closesOn = input?.closesOn && /^\d{4}-\d{2}-\d{2}$/.test(input.closesOn) ? input.closesOn : null;
  const { error } = await ctx.admin
    .from("hiring_openings")
    .update({
      title,
      slug,
      work_type: input?.workType === "remote" ? "remote" : "onsite",
      position_types: positionTypesFrom(input?.positionTypes),
      description: String(input?.description ?? "").trim().slice(0, 4000) || null,
      closes_on: closesOn,
      ai_guide: String(input?.aiGuide ?? "").trim().slice(0, 4000) || null,
      ...(Array.isArray(input?.sharedSets) ? { shared_sets: [...new Set(input.sharedSets.filter(isSectionKey))] } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't save the opening. Try again." };
  refresh(openingId);
  return { ok: true };
}

/** Saves the form being edited. Applicants keep seeing the published version. */
export async function saveDraftForm(openingId: string, questions: unknown): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const opening = await ownOpening(ctx, openingId);
  if (!opening) return { ok: false, error: "Role not found." };
  const shared = composeForm(roleFormOf(opening, []), await sharedSetsOf(ctx));
  const checked = normalizeQuestions(questions, { before: shared });
  if (!checked.ok) return { ok: false, error: checked.error };
  const { error } = await ctx.admin
    .from("hiring_openings")
    .update({ draft_questions: checked.questions, updated_at: new Date().toISOString() })
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't save the form. Try again." };
  refresh(openingId);
  return { ok: true };
}

/**
 * Starts the form from the questions of an imported sheet, so a Google
 * Form's questions don't have to be typed again. Sections and conditions
 * are then added in the builder. The published form is unchanged until
 * the next publish.
 */
export async function copyImportedQuestions(openingId: string, versionId: string): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!(await ownOpening(ctx, openingId)) || !UUID.test(versionId)) return { ok: false, error: "Role not found." };
  const { data } = await ctx.admin
    .from("hiring_form_versions")
    .select("questions")
    .eq("id", versionId)
    .eq("opening_id", openingId)
    .eq("kind", "import")
    .maybeSingle();
  if (!data) return { ok: false, error: "That import wasn't found." };
  const checked = normalizeQuestions(data.questions, { max: LIMITS.importQuestions });
  if (!checked.ok) return { ok: false, error: checked.error };
  // Only what the shared questions don't already ask. Imported questions start optional.
  const own = roleOwnQuestions(checked.questions, await sharedSetsOf(ctx))
    .slice(0, LIMITS.questions)
    .map((question) => ({ ...question, required: false }));
  if (own.length === 0) return { ok: false, error: "The shared questions already cover everything in that sheet." };
  const { error } = await ctx.admin
    .from("hiring_openings")
    .update({ draft_questions: own, updated_at: new Date().toISOString() })
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't copy the questions. Try again." };
  refresh(openingId);
  return { ok: true };
}

/**
 * Imports a combined sheet (one form for every role) as one opening per
 * role. Creates the roles that don't exist yet with their own questions,
 * fills the shared sets the first time, and makes an import version per
 * role so each applicant's page shows the questions they were asked. The
 * rows themselves are then sent with importApplications, per role.
 */
export async function prepareRoleImport(input: {
  sourceName: string;
  questions: Question[];
  /** Position types seen for each role, as answered. */
  roles: { name: string; positionTypes: string[] }[];
}): Promise<Result<{ targets: Record<string, { openingId: string; versionId: string; created: boolean }> }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const checked = normalizeQuestions(input?.questions, { max: LIMITS.importQuestions });
  if (!checked.ok) return { ok: false, error: checked.error };
  const roles = (Array.isArray(input?.roles) ? input.roles : [])
    .map((role) => ({ name: String(role?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120), positionTypes: (role?.positionTypes ?? []).filter(isPositionType) }))
    .filter((role) => role.name)
    .slice(0, 40);
  if (roles.length === 0) return { ok: false, error: "No roles were found in the sheet." };
  const split = splitCombinedQuestions(checked.questions);
  const sourceName = String(input?.sourceName ?? "").slice(0, 200) || null;

  // The sheet's own words for each position type, so imported answers match.
  const positionQuestion = checked.questions.find((question) => question.id === "position_type");
  const positionLabels: Partial<Record<string, string>> = {};
  for (const option of positionQuestion?.options ?? []) {
    const type = positionFromTextSafe(option);
    if (type && !positionLabels[type]) positionLabels[type] = option;
  }

  // The first combined import also sets up the shared questions, as live questions.
  const { count: savedSets } = await ctx.admin.from("hiring_question_sets").select("key", { count: "exact", head: true }).eq("organization_id", ctx.orgId);
  if ((savedSets ?? 0) === 0) {
    const defaults = defaultSharedSets();
    const rows = defaults.map((set) => {
      // A portfolio is asked by the roles that need it, not by everyone.
      const fromSheet = split.sets[set.key].filter((question) => question.id !== "portfolio_url").map(toLiveQuestion);
      return { organization_id: ctx.orgId, key: set.key, title: set.title, questions: fromSheet.length ? fromSheet : set.questions };
    });
    for (const row of rows) {
      const live = normalizeQuestions(row.questions);
      if (live.ok) row.questions = live.questions;
    }
    await ctx.admin.from("hiring_question_sets").upsert(rows);
  }

  const importedSets: SharedSet[] = defaultSharedSets().map((set) => ({ ...set, questions: split.sets[set.key] }));
  const { data: existing } = await ctx.admin.from("hiring_openings").select("id, title, slug").eq("organization_id", ctx.orgId);
  const targets: Record<string, { openingId: string; versionId: string; created: boolean }> = {};
  for (const role of roles) {
    const own = split.roles.get(role.name) ?? [];
    const order: PositionType[] = ["full_time", "internship", "part_time"];
    const types: PositionType[] = role.positionTypes.length ? order.filter((type) => role.positionTypes.includes(type)) : ["full_time"];
    let opening = (existing ?? []).find((row) => String(row.title).trim().toLowerCase() === role.name.toLowerCase()) as { id: string } | undefined;
    let created = false;
    if (!opening) {
      const live = normalizeQuestions(own.map(toLiveQuestion));
      const { data: made, error } = await ctx.admin
        .from("hiring_openings")
        .insert({
          organization_id: ctx.orgId,
          title: role.name,
          slug: await freeSlug(ctx.admin, ctx.orgId, role.name),
          work_type: "onsite",
          position_types: types,
          draft_questions: live.ok ? live.questions : [],
          created_by: ctx.userId,
        })
        .select("id")
        .single();
      if (error || !made) return { ok: false, error: `Couldn't create the ${role.name} opening. Try again.` };
      opening = { id: made.id as string };
      created = true;
    }
    const versionQuestions = composeForm(
      { title: role.name, positionTypes: types, sharedSets: [...SHARED_SETS.map((set) => set.key)], questions: own, positionLabels },
      importedSets,
    );
    const { data: last } = await ctx.admin.from("hiring_form_versions").select("version").eq("opening_id", opening.id).order("version", { ascending: false }).limit(1).maybeSingle();
    const { data: version, error: versionError } = await ctx.admin
      .from("hiring_form_versions")
      .insert({
        organization_id: ctx.orgId,
        opening_id: opening.id,
        version: ((last?.version as number | undefined) ?? 0) + 1,
        kind: "import",
        questions: versionQuestions,
        source_name: sourceName,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (versionError || !version) return { ok: false, error: `Couldn't prepare the ${role.name} import. Try again.` };
    targets[role.name] = { openingId: opening.id, versionId: version.id as string, created };
  }
  refresh();
  return { ok: true, targets };
}

function positionFromTextSafe(text: string): PositionType | null {
  const value = text.toLowerCase();
  if (/intern/.test(value)) return "internship";
  if (/part/.test(value)) return "part_time";
  if (/full|job/.test(value)) return "full_time";
  return null;
}

/** Publishes the draft as a new version. A first publish also opens the opening. */
export async function publishForm(openingId: string): Promise<Result<{ version: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const opening = await ownOpening(ctx, openingId);
  if (!opening) return { ok: false, error: "Role not found." };
  // The whole form: shared sets, position details and this role's own questions.
  const composed = composeForm(roleFormOf(opening, (opening.draft_questions as Question[]) ?? []), await sharedSetsOf(ctx));
  const checked = normalizeQuestions(composed, { forPublish: true });
  if (!checked.ok) return { ok: false, error: checked.error };
  const { data: last } = await ctx.admin
    .from("hiring_form_versions")
    .select("version")
    .eq("opening_id", openingId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const version = ((last?.version as number | undefined) ?? 0) + 1;
  const { data: created, error } = await ctx.admin
    .from("hiring_form_versions")
    .insert({ organization_id: ctx.orgId, opening_id: openingId, version, kind: "published", questions: checked.questions, created_by: ctx.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "Couldn't publish the form. Try again." };
  const { error: pointError } = await ctx.admin
    .from("hiring_openings")
    .update({
      current_version_id: created.id,
      status: opening.status === "draft" ? "open" : opening.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId);
  if (pointError) return { ok: false, error: "Couldn't publish the form. Try again." };
  refresh(openingId);
  return { ok: true, version };
}

export async function setOpeningStatus(openingId: string, status: string): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!Object.prototype.hasOwnProperty.call(OPENING_STATUSES, status) || status === "draft") return { ok: false, error: "Choose open, paused or closed." };
  const opening = await ownOpening(ctx, openingId);
  if (!opening) return { ok: false, error: "Role not found." };
  if (status === "open" && !opening.current_version_id) return { ok: false, error: "Publish the form first." };
  const { error } = await ctx.admin
    .from("hiring_openings")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't change the opening. Try again." };
  refresh(openingId);
  return { ok: true };
}

/** Deletes an opening that has no applicants. One with applicants is closed instead. */
export async function deleteOpening(openingId: string): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!(await ownOpening(ctx, openingId))) return { ok: false, error: "Role not found." };
  const { count } = await ctx.admin.from("hiring_applications").select("id", { count: "exact", head: true }).eq("opening_id", openingId);
  if ((count ?? 0) > 0) return { ok: false, error: "This role has applicants. Close it instead, so their records are kept." };
  const { error } = await ctx.admin.from("hiring_openings").delete().eq("id", openingId).eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't delete the opening. Try again." };
  refresh();
  return { ok: true };
}

/** Moves one or more applications to a stage, logging each change. */
export async function setStage(applicationIds: string[], stage: string): Promise<Result<{ changed: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!isStage(stage)) return { ok: false, error: "Choose a stage." };
  const list = ids(applicationIds);
  if (list.length === 0) return { ok: false, error: "Choose at least one applicant." };
  const { data: current } = await ctx.admin
    .from("hiring_applications")
    .select("id, stage, opening_id")
    .in("id", list)
    .eq("organization_id", ctx.orgId);
  const moving = (current ?? []).filter((row) => row.stage !== stage);
  if (moving.length === 0) return { ok: true, changed: 0 };
  const { error } = await ctx.admin
    .from("hiring_applications")
    .update({ stage, updated_at: new Date().toISOString() })
    .in(
      "id",
      moving.map((row) => row.id as string),
    )
    .eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't change the stage. Try again." };
  await ctx.admin.from("hiring_activity").insert(
    moving.map((row) => ({
      organization_id: ctx.orgId,
      application_id: row.id,
      actor_id: ctx.userId,
      kind: "stage",
      from_stage: row.stage,
      to_stage: stage,
    })),
  );
  refresh(moving.length === 1 ? (moving[0].opening_id as string) : undefined, moving.length === 1 ? (moving[0].id as string) : undefined);
  if (moving.length > 1) for (const openingId of new Set(moving.map((row) => row.opening_id as string))) revalidatePath(`/hiring/${openingId}`);
  return { ok: true, changed: moving.length };
}

export async function setRating(applicationId: string, rating: number | null): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!UUID.test(applicationId)) return { ok: false, error: "Applicant not found." };
  const value = rating === null ? null : Math.round(Number(rating));
  if (value !== null && !(value >= 1 && value <= 10)) return { ok: false, error: "Rate from 1 to 10." };
  const { data, error } = await ctx.admin
    .from("hiring_applications")
    .update({ rating: value, updated_at: new Date().toISOString() })
    .eq("id", applicationId)
    .eq("organization_id", ctx.orgId)
    .select("opening_id")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't save the rating. Try again." };
  await ctx.admin.from("hiring_activity").insert({
    organization_id: ctx.orgId,
    application_id: applicationId,
    actor_id: ctx.userId,
    kind: "rating",
    body: value === null ? "Cleared the rating" : `Rated ${value}/10`,
  });
  refresh(data.opening_id as string, applicationId);
  return { ok: true };
}

/**
 * Saves the applicant's notepad as it's typed. No page refresh: the person
 * typing already sees their words, and a refresh would move their cursor.
 */
export async function saveNotes(applicationId: string, body: string): Promise<Result<{ savedAt: string }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!UUID.test(applicationId)) return { ok: false, error: "Applicant not found." };
  const text = storable(String(body ?? "")).slice(0, 20000);
  const savedAt = new Date().toISOString();
  const { data, error } = await ctx.admin
    .from("hiring_applications")
    .update({ notes: text.trim() ? text : null, notes_updated_at: savedAt, notes_updated_by: ctx.userId })
    .eq("id", applicationId)
    .eq("organization_id", ctx.orgId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Couldn't save the notes. Try again." };
  return { ok: true, savedAt };
}

/** Deletes applications for good, with their CVs and history. */
export async function deleteApplications(applicationIds: string[]): Promise<Result<{ deleted: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const list = ids(applicationIds);
  if (list.length === 0) return { ok: false, error: "Choose at least one applicant." };
  const { data: own } = await ctx.admin.from("hiring_applications").select("id").in("id", list).eq("organization_id", ctx.orgId);
  const mine = (own ?? []).map((row) => row.id as string);
  if (mine.length === 0) return { ok: false, error: "Applicant not found." };
  await deleteFilesFor(ctx.admin, "application", mine);
  const { error } = await ctx.admin.from("hiring_applications").delete().in("id", mine).eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't delete. Try again." };
  refresh();
  return { ok: true, deleted: mine.length };
}

/** One applicant for the quick view, without leaving the list. */
export async function loadApplicant(applicationId: string): Promise<Result<{ app: ApplicationDetail }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const app = await getApplication(applicationId);
  return app ? { ok: true, app } : { ok: false, error: "Applicant not found." };
}

/** The next page of a list, loaded in the background after the first page shows. */
export async function loadApplications(openingId: string | null, before: string | null, since: string | null): Promise<Result<{ rows: ApplicationRow[]; hasMore: boolean }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const page = await getApplications(openingId, { before, since, limit: MORE_PAGE });
  return { ok: true, rows: page.rows, hasMore: page.hasMore };
}

/** Stars applicants (or takes the star off). One star, shared by the hiring team. */
export async function starApplications(applicationIds: string[], starred: boolean): Promise<Result<{ changed: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const list = ids(applicationIds);
  if (list.length === 0) return { ok: false, error: "Choose at least one applicant." };
  const { data, error } = await ctx.admin
    .from("hiring_applications")
    .update(starred ? { starred_at: new Date().toISOString(), starred_by: ctx.userId } : { starred_at: null, starred_by: null })
    .in("id", list)
    .eq("organization_id", ctx.orgId)
    .select("id");
  if (error) return { ok: false, error: "Couldn't update the star. Try again." };
  return { ok: true, changed: data?.length ?? 0 };
}

/** Clears the "not opened yet" dot: for chosen applicants, or for everyone when ids is "all". */
export async function markOpened(applicationIds: string[] | "all", openingId: string | null = null): Promise<Result<{ changed: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  let query = ctx.admin
    .from("hiring_applications")
    .update({ opened_at: new Date().toISOString(), opened_by: ctx.userId })
    .eq("organization_id", ctx.orgId)
    .is("opened_at", null);
  if (applicationIds === "all") {
    if (openingId && UUID.test(openingId)) query = query.eq("opening_id", openingId);
  } else {
    const list = ids(applicationIds);
    if (list.length === 0) return { ok: false, error: "Choose at least one applicant." };
    query = query.in("id", list);
  }
  const { data, error } = await query.select("id");
  if (error) return { ok: false, error: "Couldn't update. Try again." };
  return { ok: true, changed: data?.length ?? 0 };
}

/** Archives applicants (or brings them back). Nothing is deleted. */
export async function archiveApplications(applicationIds: string[], archived: boolean): Promise<Result<{ changed: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const list = ids(applicationIds);
  if (list.length === 0) return { ok: false, error: "Choose at least one applicant." };
  const { data, error } = await ctx.admin
    .from("hiring_applications")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .in("id", list)
    .eq("organization_id", ctx.orgId)
    .select("id");
  if (error) return { ok: false, error: "Couldn't update. Try again." };
  await ctx.admin.from("hiring_activity").insert(
    (data ?? []).map((row) => ({ organization_id: ctx.orgId, application_id: row.id, actor_id: ctx.userId, kind: "note", body: archived ? "Archived" : "Brought back from the archive" })),
  );
  refresh();
  return { ok: true, changed: data?.length ?? 0 };
}

/**
 * Reads every salary again from the applicant's own words, with the rules
 * in parseSalary. For imports made before "50k" and "70k to 80k" were understood.
 */
export async function rereadSalaries(): Promise<Result<{ changed: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  let changed = 0;
  for (let from = 0; from < 50000; from += 1000) {
    const { data } = await ctx.admin
      .from("hiring_applications")
      .select("id, answers, expected_salary, expected_salary_max")
      .eq("organization_id", ctx.orgId)
      .order("id")
      .range(from, from + 999);
    if (!data || data.length === 0) break;
    const updates = data
      .map((row) => {
        const columns = standardColumns((row.answers ?? {}) as Record<string, unknown>);
        const same = Number(row.expected_salary ?? NaN) === Number(columns.expected_salary ?? NaN) || (row.expected_salary === null && columns.expected_salary === null);
        const sameMax = Number(row.expected_salary_max ?? NaN) === Number(columns.expected_salary_max ?? NaN) || (row.expected_salary_max === null && columns.expected_salary_max === null);
        return same && sameMax ? null : { id: row.id as string, expected_salary: columns.expected_salary, expected_salary_max: columns.expected_salary_max };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    for (let index = 0; index < updates.length; index += 20) {
      await Promise.all(
        updates.slice(index, index + 20).map((item) =>
          ctx.admin.from("hiring_applications").update({ expected_salary: item.expected_salary, expected_salary_max: item.expected_salary_max }).eq("id", item.id).eq("organization_id", ctx.orgId),
        ),
      );
    }
    changed += updates.length;
    if (data.length < 1000) break;
  }
  refresh();
  return { ok: true, changed };
}

/** Files an admin added to an applicant (a test task, a portfolio), once uploaded. */
export async function attachApplicationFiles(applicationId: string, fileIds: string[]): Promise<Result> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!UUID.test(applicationId)) return { ok: false, error: "Applicant not found." };
  const { data: app } = await ctx.admin.from("hiring_applications").select("id, opening_id").eq("id", applicationId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!app) return { ok: false, error: "Applicant not found." };
  const list = ids(fileIds);
  await attachFiles(ctx.admin, { fileIds: list, ownerType: "application", ownerId: applicationId, uploadedBy: ctx.userId, organizationId: ctx.orgId });
  refresh(app.opening_id as string, applicationId);
  return { ok: true };
}

const MAX_CHUNK = 250;

/** Text Postgres can store: no NUL characters or broken surrogate pairs (they come from pasted text). */
function storable(text: string): string {
  return text.replace(/\u0000/g, "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function cleanAnswerValue(value: unknown): string | string[] | number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return storable(value).slice(0, 5000);
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string").slice(0, 30).map((item) => storable(item).slice(0, 200));
  return null;
}

/**
 * Saves a chunk of imported applications. The first chunk sends the
 * questions and gets back a version id; later chunks send that id. Rows
 * already imported (same key) are skipped, so an import can be run again.
 */
export async function importApplications(
  openingId: string,
  input: {
    versionId: string | null;
    sourceName: string;
    questions: Question[] | null;
    applications: ImportedApplication[];
    /** Update applicants already here (same email or phone) instead of adding them again: a Notion export's stages, ratings and notes. */
    matchExisting?: boolean;
  },
): Promise<Result<{ versionId: string; added: number; updated: number; skipped: number; failed: number; failure: string | null }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!(await ownOpening(ctx, openingId))) return { ok: false, error: "Role not found." };
  const rows = Array.isArray(input?.applications) ? input.applications.slice(0, MAX_CHUNK) : [];

  let versionId = input?.versionId && UUID.test(input.versionId) ? input.versionId : null;
  let questions: Question[];
  if (versionId) {
    const { data } = await ctx.admin
      .from("hiring_form_versions")
      .select("questions")
      .eq("id", versionId)
      .eq("opening_id", openingId)
      .eq("kind", "import")
      .maybeSingle();
    if (!data) return { ok: false, error: "The import was interrupted. Start it again." };
    questions = data.questions as Question[];
  } else {
    const checked = normalizeQuestions(input?.questions, { max: LIMITS.importQuestions });
    if (!checked.ok) return { ok: false, error: checked.error };
    questions = checked.questions;
    const { data: last } = await ctx.admin
      .from("hiring_form_versions")
      .select("version")
      .eq("opening_id", openingId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: created, error } = await ctx.admin
      .from("hiring_form_versions")
      .insert({
        organization_id: ctx.orgId,
        opening_id: openingId,
        version: ((last?.version as number | undefined) ?? 0) + 1,
        kind: "import",
        questions,
        source_name: String(input?.sourceName ?? "").slice(0, 200) || null,
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: "Couldn't start the import. Try again." };
    versionId = created.id as string;
  }

  const known = new Set(questions.map((question) => question.id));
  // Applicants already in this opening, by email and by phone, for updating.
  const existing = new Map<string, { id: string; applied_role: string | null; position_type: string | null }>();
  if (input?.matchExisting) {
    const { data: current } = await ctx.admin
      .from("hiring_applications")
      .select("id, email, phone, applied_role, position_type")
      .eq("opening_id", openingId)
      .limit(20000);
    for (const row of current ?? []) {
      const entry = { id: row.id as string, applied_role: row.applied_role as string | null, position_type: row.position_type as string | null };
      if (row.email) existing.set(`e:${String(row.email).toLowerCase()}`, entry);
      const digits = phoneKey(row.phone as string | null);
      if (digits) existing.set(`p:${digits}`, entry);
    }
  }
  let updated = 0;
  const seen = new Set<string>();
  const records: Record<string, unknown>[] = [];
  const extras = new Map<string, { note: string | null }>();
  for (const row of rows) {
    const ref = typeof row?.sourceRef === "string" && /^import:[0-9a-f]{16}$/.test(row.sourceRef) ? row.sourceRef : null;
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    const answers: Record<string, string | string[] | number> = {};
    for (const [key, value] of Object.entries(row.answers ?? {})) {
      if (!known.has(key)) continue;
      const clean = cleanAnswerValue(value);
      if (clean !== null && clean !== "") answers[key] = clean;
    }
    const columns = standardColumns(answers);
    if (input?.matchExisting) {
      const digits = phoneKey(columns.phone);
      const match = (columns.email && existing.get(`e:${columns.email}`)) || (digits && existing.get(`p:${digits}`)) || null;
      if (match) {
        const change: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (isStage(row.stage) && row.stage !== "applied") change.stage = row.stage;
        if (typeof row.rating === "number" && row.rating >= 1 && row.rating <= 10) change.rating = Math.round(row.rating);
        if (!match.applied_role && columns.applied_role) change.applied_role = columns.applied_role;
        if (!match.position_type && columns.position_type) change.position_type = columns.position_type;
        await ctx.admin.from("hiring_applications").update(change).eq("id", match.id).eq("organization_id", ctx.orgId);
        const note = typeof row.note === "string" ? row.note.trim().slice(0, 4000) : "";
        if (note) await ctx.admin.from("hiring_activity").insert({ organization_id: ctx.orgId, application_id: match.id, kind: "note", body: note });
        updated += 1;
        continue;
      }
    }
    const submitted = typeof row.submittedAt === "string" && !Number.isNaN(Date.parse(row.submittedAt)) ? row.submittedAt : null;
    const rating = typeof row.rating === "number" && row.rating >= 1 && row.rating <= 10 ? Math.round(row.rating) : null;
    records.push({
      organization_id: ctx.orgId,
      opening_id: openingId,
      form_version_id: versionId,
      source: "import",
      source_ref: ref,
      stage: isStage(row.stage) ? row.stage : "applied",
      rating,
      ...columns,
      position_type: columns.position_type ?? (isPositionType(row.positionType) ? row.positionType : null),
      answers,
      must_have_failures: mustHaveFailures(questions, answers),
      ...(submitted ? { submitted_at: submitted } : {}),
      // History, not news: imported applicants don't get the "not opened yet" dot.
      opened_at: new Date().toISOString(),
    });
    extras.set(ref, { note: typeof row.note === "string" ? row.note.slice(0, 4000) || null : null });
  }
  if (records.length === 0) {
    if (updated) refresh(openingId);
    return { ok: true, versionId, added: 0, updated, skipped: rows.length - updated, failed: 0, failure: null };
  }

  const save = (batch: Record<string, unknown>[]) =>
    ctx.admin.from("hiring_applications").upsert(batch, { onConflict: "opening_id,source_ref", ignoreDuplicates: true }).select("id, source_ref, submitted_at");
  let { data: inserted, error } = await save(records);
  let failed = 0;
  let failure: string | null = null;
  if (error) {
    // One bad row shouldn't stop the rest: save them one at a time and report the ones that can't be saved.
    console.error("[hiring] Import chunk failed, saving rows one by one:", error.message);
    inserted = [];
    for (const record of records) {
      const single = await save([record]);
      if (single.error) {
        failed += 1;
        failure ??= `${String(record.full_name)}: ${single.error.message}`;
        console.error("[hiring] Row not imported:", record.full_name, single.error.message);
      } else inserted.push(...(single.data ?? []));
    }
    error = null;
  }
  const activity: Record<string, unknown>[] = [];
  for (const row of inserted ?? []) {
    activity.push({
      organization_id: ctx.orgId,
      application_id: row.id,
      actor_id: ctx.userId,
      kind: "imported",
      body: input?.sourceName ? `Imported from ${String(input.sourceName).slice(0, 200)}` : "Imported",
      created_at: row.submitted_at,
    });
    const note = extras.get(row.source_ref as string)?.note;
    if (note) activity.push({ organization_id: ctx.orgId, application_id: row.id, actor_id: null, kind: "note", body: note, created_at: row.submitted_at });
  }
  if (activity.length) await ctx.admin.from("hiring_activity").insert(activity);
  refresh(openingId);
  const added = inserted?.length ?? 0;
  return { ok: true, versionId, added, updated, skipped: rows.length - added - updated - failed, failed, failure };
}

/** Applications as a CSV file: one opening's, or everyone's. */
export async function exportApplications(openingId: string | null): Promise<Result<{ csv: string; filename: string }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  let questions: Question[] = [];
  let title = "all-applicants";
  if (openingId) {
    const opening = await ownOpening(ctx, openingId);
    if (!opening) return { ok: false, error: "Role not found." };
    title = slugify(opening.title) || "applicants";
    if (opening.current_version_id) {
      const { data } = await ctx.admin.from("hiring_form_versions").select("questions").eq("id", opening.current_version_id).maybeSingle();
      questions = ((data?.questions as Question[] | undefined) ?? []).filter((question) => question.role !== "standard" && question.type !== "file");
    }
  }
  let query = ctx.admin
    .from("hiring_applications")
    .select("full_name, email, phone, city, channel, expected_salary, start_when, portfolio_url, position_type, stage, rating, ai_score, submitted_at, answers, opening:hiring_openings!inner(title)")
    .eq("organization_id", ctx.orgId)
    .order("submitted_at", { ascending: false })
    .limit(MAX_IMPORT_ROWS * 3);
  if (openingId) query = query.eq("opening_id", openingId);
  const { data, error } = await query;
  if (error) return { ok: false, error: "Couldn't export. Try again." };
  const header = [
    "Applied",
    "Role",
    "Name",
    "Email",
    "WhatsApp",
    "City",
    "Source",
    "Position type",
    "Expected salary",
    "Start",
    "Portfolio",
    "Stage",
    "Rating",
    "AI score",
    ...questions.map((question) => question.label),
  ];
  const lines = ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
    const answers = (row.answers ?? {}) as Record<string, unknown>;
    return [
      String(row.submitted_at ?? "").slice(0, 16).replace("T", " "),
      (row.opening as { title: string }).title,
      row.full_name,
      row.email,
      row.phone,
      row.city,
      row.channel,
      positionTypeLabel(row.position_type as string | null),
      row.expected_salary,
      row.start_when,
      row.portfolio_url,
      stageLabel(String(row.stage)),
      row.rating,
      row.ai_score,
      ...questions.map((question) => answerText(answers[question.id])),
    ];
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return { ok: true, csv: toCsv([header, ...lines]), filename: `${title}-${stamp}.csv` };
}


/** Publishes every role that already has a live form, so a shared-question change reaches applicants. */
export async function republishAll(): Promise<Result<{ published: number; failed: string[] }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const { data } = await ctx.admin
    .from("hiring_openings")
    .select("id, title")
    .eq("organization_id", ctx.orgId)
    .not("current_version_id", "is", null)
    .neq("status", "closed");
  let published = 0;
  const failed: string[] = [];
  for (const row of data ?? []) {
    const result = await publishForm(row.id as string);
    if (result.ok) published += 1;
    else failed.push(`${row.title}: ${result.error}`);
  }
  return { ok: true, published, failed };
}

/** Removes everything one import added to a role: its applicants, their history and files, and the import itself. */
export async function undoImport(openingId: string, versionId: string): Promise<Result<{ removed: number }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!(await ownOpening(ctx, openingId)) || !UUID.test(versionId)) return { ok: false, error: "Role not found." };
  const { data: version } = await ctx.admin.from("hiring_form_versions").select("id").eq("id", versionId).eq("opening_id", openingId).eq("kind", "import").maybeSingle();
  if (!version) return { ok: false, error: "That import wasn't found." };
  const { data: rows } = await ctx.admin.from("hiring_applications").select("id").eq("form_version_id", versionId).eq("source", "import").limit(20000);
  const ids = (rows ?? []).map((row) => row.id as string);
  for (let start = 0; start < ids.length; start += 500) {
    const chunk = ids.slice(start, start + 500);
    await deleteFilesFor(ctx.admin, "application", chunk);
    const { error } = await ctx.admin.from("hiring_applications").delete().in("id", chunk).eq("organization_id", ctx.orgId);
    if (error) return { ok: false, error: "Couldn't undo the import. Try again." };
  }
  await ctx.admin.from("hiring_form_versions").delete().eq("id", versionId);
  refresh(openingId);
  return { ok: true, removed: ids.length };
}

/** A careers site picture (a logo) the browser just uploaded: kept, and usable in the settings. */
export async function attachSiteImage(fileId: string): Promise<Result<{ value: string }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  if (!UUID.test(fileId)) return { ok: false, error: "That upload wasn't found." };
  await attachFiles(ctx.admin, { fileIds: [fileId], ownerType: "careers_site", ownerId: ctx.orgId, uploadedBy: ctx.userId, organizationId: ctx.orgId });
  const { data } = await ctx.admin.from("files").select("status").eq("id", fileId).eq("owner_type", "careers_site").maybeSingle();
  if (data?.status !== "attached") return { ok: false, error: "That upload wasn't found." };
  return { ok: true, value: `file:${fileId}` };
}

/** Saves the careers site's look and words. The site picks them up within a minute. */
export async function saveSiteSettings(input: unknown): Promise<Result<{ site: SiteSettings }>> {
  const ctx = await context();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const site = normalizeSite(input);
  // Uploaded pictures it no longer uses are removed (a replaced logo).
  const used = [imageFileId(site.logoUrl), imageFileId(site.logoOnLightUrl)].filter(Boolean) as string[];
  const { data: pictures } = await ctx.admin.from("files").select("id").eq("owner_type", "careers_site").eq("owner_id", ctx.orgId).eq("status", "attached");
  const unused = (pictures ?? []).map((row) => row.id as string).filter((id) => !used.includes(id));
  if (unused.length) await removeFiles(ctx.admin, unused);
  const { error } = await ctx.admin
    .from("hiring_site")
    .upsert({ organization_id: ctx.orgId, settings: site, updated_at: new Date().toISOString(), updated_by: ctx.userId });
  if (error) return { ok: false, error: "Couldn't save. If the careers site migration (20261128000008) isn't run yet, run it in Supabase." };
  revalidatePath("/hiring/site");
  revalidatePath("/hiring/careers", "layout");
  return { ok: true, site };
}
