import { createAdminClient } from "@/lib/supabase/admin";
import { readSavedReview } from "@/lib/ai/applicant-review";
import { normalizeBrief } from "@/lib/ai/role-brief";
import { findCv } from "@/lib/hiring/cv-text";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import {
  STAGES,
  answerText,
  isPositionType,
  isStage,
  phoneKey,
  type OpeningStatus,
  type Question,
  type Stage,
  type WorkType,
} from "@/lib/hiring/schema";
import { defaultSharedSets, roleOwnQuestions, type SharedSet } from "@/lib/hiring/compose";
import { DEFAULT_SITE, normalizeSite, type SiteSettings } from "@/lib/hiring/site";
import type {
  ActivityEntry,
  ApplicationDetail,
  ApplicationRow,
  ApplicationsList,
  OpeningDetail,
  OpeningSummary,
} from "@/lib/hiring/types";

// Manage > Hiring, read side. Owners and admins only: every function checks
// that first, then reads with the service role, because nobody signed in can
// read the hiring tables (applicant data is personal data).

type AdminClient = ReturnType<typeof createAdminClient>;

/** Most applications one list loads; the page says when there are more. */
export const LIST_LIMIT = 2000;
const QUESTION_ID = /^[a-z][a-z0-9_]{0,39}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function context(): Promise<{ admin: AdminClient; orgId: string; userId: string } | null> {
  const user = await requireAdminUser();
  const me = await getCurrentProfile();
  if (!me?.organization_id) return null;
  return { admin: createAdminClient(), orgId: me.organization_id, userId: user.id };
}

function emptyCounts(): Record<Stage, number> {
  return Object.fromEntries(STAGES.map((stage) => [stage.key, 0])) as Record<Stage, number>;
}

type OpeningRow = {
  id: string;
  title: string;
  slug: string;
  work_type: string;
  position_types: string[] | null;
  status: string;
  closes_on: string | null;
  description?: string | null;
  ai_guide?: string | null;
  ai_brief?: unknown;
  ai_brief_updated_at?: string | null;
  ai_doc_ids?: string[] | null;
  draft_questions?: unknown;
  shared_sets?: string[] | null;
  current_version_id: string | null;
  version?: { version: number; questions: unknown } | null;
};

const OPENING_COLUMNS =
  "id, title, slug, work_type, position_types, status, closes_on, current_version_id, version:hiring_form_versions!hiring_openings_current_version_fkey(version, questions)";

function summary(row: OpeningRow, counts: Record<Stage, number>, total: number, newThisWeek: number): OpeningSummary {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    workType: (row.work_type === "remote" ? "remote" : "onsite") as WorkType,
    positionTypes: (row.position_types ?? []).filter(isPositionType),
    status: row.status as OpeningStatus,
    closesOn: row.closes_on,
    version: row.version?.version ?? null,
    total,
    newThisWeek,
    counts,
  };
}

function questionsOf(value: unknown): Question[] {
  return Array.isArray(value) ? (value as Question[]) : [];
}

export interface HiringOverview {
  /** False until the hiring migration has been run. */
  ready: boolean;
  openings: OpeningSummary[];
}

export async function getHiringOverview(): Promise<HiringOverview> {
  const ctx = await context();
  if (!ctx) return { ready: false, openings: [] };
  const [{ data: openings, error }, { data: apps }] = await Promise.all([
    ctx.admin.from("hiring_openings").select(OPENING_COLUMNS).eq("organization_id", ctx.orgId).order("created_at", { ascending: false }),
    ctx.admin
      .from("hiring_applications")
      .select("opening_id, stage, submitted_at")
      .eq("organization_id", ctx.orgId)
      .is("archived_at", null)
      .limit(20000),
  ]);
  if (error) return { ready: false, openings: [] };
  const weekAgo = Date.now() - 7 * 86400000;
  const tally = new Map<string, { counts: Record<Stage, number>; total: number; fresh: number }>();
  for (const app of apps ?? []) {
    const entry = tally.get(app.opening_id as string) ?? { counts: emptyCounts(), total: 0, fresh: 0 };
    if (isStage(app.stage)) entry.counts[app.stage] += 1;
    entry.total += 1;
    if (Date.parse(app.submitted_at as string) >= weekAgo) entry.fresh += 1;
    tally.set(app.opening_id as string, entry);
  }
  return {
    ready: true,
    openings: ((openings ?? []) as unknown as OpeningRow[]).map((row) => {
      const entry = tally.get(row.id);
      return summary(row, entry?.counts ?? emptyCounts(), entry?.total ?? 0, entry?.fresh ?? 0);
    }),
  };
}

export async function getOpening(openingId: string): Promise<OpeningDetail | null> {
  if (!UUID.test(openingId)) return null;
  const ctx = await context();
  if (!ctx) return null;
  const { data, error } = await ctx.admin
    .from("hiring_openings")
    .select(`${OPENING_COLUMNS}, description, ai_guide, ai_brief, ai_brief_updated_at, ai_doc_ids, draft_questions, shared_sets`)
    .eq("id", openingId)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as OpeningRow;
  const { data: apps } = await ctx.admin.from("hiring_applications").select("stage, submitted_at").eq("opening_id", openingId).is("archived_at", null).limit(20000);
  const counts = emptyCounts();
  const weekAgo = Date.now() - 7 * 86400000;
  let fresh = 0;
  for (const app of apps ?? []) {
    if (isStage(app.stage)) counts[app.stage] += 1;
    if (Date.parse(app.submitted_at as string) >= weekAgo) fresh += 1;
  }
  // A role's own questions never repeat a shared one; older drafts may, from before imports filtered them.
  const sharedIds = new Set((await getSharedSets()).flatMap((set) => set.questions.map((question) => question.id)));
  const draft = questionsOf(row.draft_questions).filter((question) => !sharedIds.has(question.id));
  const live = row.version ? questionsOf(row.version.questions) : null;
  const { data: imported } = await ctx.admin
    .from("hiring_form_versions")
    .select("id, source_name, questions, created_at")
    .eq("opening_id", openingId)
    .eq("kind", "import")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let lastImport: OpeningDetail["lastImport"] = null;
  if (imported) {
    const { count } = await ctx.admin.from("hiring_applications").select("id", { count: "exact", head: true }).eq("form_version_id", imported.id);
    lastImport = {
      versionId: imported.id as string,
      sourceName: (imported.source_name as string | null) ?? null,
      applicants: count ?? 0,
      // Only the questions the shared sets don't already ask.
      questions: roleOwnQuestions(questionsOf(imported.questions), await getSharedSets()).filter((question) => question.type !== "section").length,
      createdAt: imported.created_at as string,
    };
  }
  return {
    ...summary(row, counts, apps?.length ?? 0, fresh),
    description: row.description ?? null,
    aiGuide: row.ai_guide ?? null,
    aiBrief: row.ai_brief ? normalizeBrief(row.ai_brief) : null,
    aiBriefUpdatedAt: row.ai_brief_updated_at ?? null,
    aiDocIds: row.ai_doc_ids ?? [],
    draftQuestions: draft,
    liveQuestions: live,
    sharedSets: row.shared_sets ?? [],
    lastImport,
    // Whether the live form still matches is decided when publishing; a draft only differs once edited.
    unpublished: live === null,
  };
}

type AppRow = {
  id: string;
  opening_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  channel: string | null;
  expected_salary: number | string | null;
  expected_salary_max: number | string | null;
  start_when: string | null;
  position_type: string | null;
  applied_role: string | null;
  stage: string;
  rating: number | null;
  must_have_failures: string[] | null;
  ai_score: number | null;
  source: string;
  submitted_at: string;
  archived_at?: string | null;
  starred_at?: string | null;
  opened_at?: string | null;
  campaign?: string | null;
  salary_text?: unknown;
  [glance: string]: unknown;
};

const ROW_COLUMNS =
  "id, opening_id, full_name, email, phone, city, channel, expected_salary, expected_salary_max, salary_text:answers->>expected_salary, start_when, position_type, applied_role, stage, rating, must_have_failures, ai_score, source, submitted_at, archived_at, starred_at, opened_at, campaign";

/** The first page a list shows; the rest loads in the background in bigger pages. */
export const FIRST_PAGE = 100;
export const MORE_PAGE = 500;

/**
 * A page of applications for one opening, or for all of them when openingId
 * is null: the newest first, submitted before `before` and on or after
 * `since` (ISO times, both optional).
 */
export async function getApplications(
  openingId: string | null,
  options: { before?: string | null; since?: string | null; sinceDays?: number; limit?: number } = {},
): Promise<ApplicationsList> {
  const empty: ApplicationsList = { rows: [], glanceQuestions: [], hasMustHaves: false, hasMore: false, failed: false };
  if (openingId && !UUID.test(openingId)) return empty;
  const ctx = await context();
  if (!ctx) return empty;
  const limit = Math.min(Math.max(options.limit ?? FIRST_PAGE, 1), MORE_PAGE);
  const validTime = (value: string | null | undefined) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null);

  const { data: openings } = await ctx.admin
    .from("hiring_openings")
    .select("id, title, draft_questions, version:hiring_form_versions!hiring_openings_current_version_fkey(questions)")
    .eq("organization_id", ctx.orgId);
  const titles = new Map<string, string>();
  let glanceQuestions: { id: string; label: string }[] = [];
  let hasMustHaves = false;
  for (const opening of (openings ?? []) as unknown as { id: string; title: string; draft_questions: unknown; version: { questions: unknown } | null }[]) {
    titles.set(opening.id, opening.title);
    if (opening.id === openingId) {
      const questions = opening.version ? questionsOf(opening.version.questions) : questionsOf(opening.draft_questions);
      hasMustHaves = questions.some((question) => question.role === "must");
      glanceQuestions = questions
        .filter((question) => question.role === "glance" && !question.hidden && QUESTION_ID.test(question.id))
        .slice(0, 6)
        .map((question) => ({ id: question.id, label: question.label }));
    }
  }
  if (openingId && !titles.has(openingId)) return empty;

  // Glance answers are read straight out of the answers column, one key each.
  const glanceSelect = glanceQuestions.map((question, index) => `g${index}:answers->${question.id}`).join(", ");
  let query = ctx.admin
    .from("hiring_applications")
    .select(glanceSelect ? `${ROW_COLUMNS}, ${glanceSelect}` : ROW_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .order("submitted_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (openingId) query = query.eq("opening_id", openingId);
  const before = validTime(options.before);
  const since = options.sinceDays ? new Date(Date.now() - options.sinceDays * 86400000).toISOString() : validTime(options.since);
  if (before) query = query.lt("submitted_at", before);
  if (since) query = query.gte("submitted_at", since);
  const { data, error } = await query;
  // Said out loud, so a failed read never looks like "no applicants".
  if (error) return { ...empty, failed: true };
  const list = ((data ?? []) as unknown as AppRow[]).slice(0, limit);

  // Repeat applicants: other applications with the same email or phone, anywhere in the organization.
  const emails = [...new Set(list.map((row) => row.email?.trim().toLowerCase()).filter((value): value is string => !!value))];
  const phones = [...new Set(list.map((row) => row.phone).filter((value): value is string => !!value))];
  const related: { id: string; email: string | null; phone: string | null; opening_id: string; submitted_at: string; stage: string }[] = [];
  const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size));
  await Promise.all([
    ...chunks(emails, 100).map(async (chunk) => {
      const { data: found } = await ctx.admin.from("hiring_applications").select("id, email, phone, opening_id, submitted_at, stage").eq("organization_id", ctx.orgId).in("email", chunk).limit(2000);
      related.push(...((found ?? []) as typeof related));
    }),
    ...chunks(phones, 100).map(async (chunk) => {
      const { data: found } = await ctx.admin.from("hiring_applications").select("id, email, phone, opening_id, submitted_at, stage").eq("organization_id", ctx.orgId).in("phone", chunk).limit(2000);
      related.push(...((found ?? []) as typeof related));
    }),
  ]);
  const byKey = new Map<string, Map<string, (typeof related)[number]>>();
  for (const app of related) {
    for (const key of contactKeys(app.email, app.phone)) {
      if (!byKey.has(key)) byKey.set(key, new Map());
      byKey.get(key)!.set(app.id, app);
    }
  }

  const rows: ApplicationRow[] = list.map((row) => {
    const glance: Record<string, string> = {};
    glanceQuestions.forEach((question, index) => {
      glance[question.id] = answerText(row[`g${index}`]);
    });
    const others = new Map<string, (typeof related)[number]>();
    for (const key of contactKeys(row.email, row.phone)) for (const [id, app] of byKey.get(key) ?? []) if (id !== row.id) others.set(id, app);
    return {
      id: row.id,
      openingId: row.opening_id,
      openingTitle: titles.get(row.opening_id) ?? "",
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      city: row.city,
      channel: row.channel,
      expectedSalary: row.expected_salary === null ? null : Number(row.expected_salary),
      expectedSalaryMax: row.expected_salary_max === null ? null : Number(row.expected_salary_max),
      salaryText: typeof row.salary_text === "string" ? row.salary_text.slice(0, 200) : null,
      startWhen: row.start_when,
      positionType: isPositionType(row.position_type) ? row.position_type : null,
      appliedRole: row.applied_role,
      stage: isStage(row.stage) ? row.stage : "applied",
      rating: row.rating,
      mustFailures: row.must_have_failures?.length ?? 0,
      aiScore: row.ai_score,
      source: row.source as ApplicationRow["source"],
      submittedAt: row.submitted_at,
      archived: row.archived_at !== null && row.archived_at !== undefined,
      starred: !!row.starred_at,
      opened: !!row.opened_at,
      campaign: row.campaign ?? null,
      glance,
      repeats: others.size,
      others: [...others.values()]
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
        .slice(0, 12)
        .map((app) => ({ id: app.id, openingTitle: titles.get(app.opening_id) ?? "", submittedAt: app.submitted_at, stage: isStage(app.stage) ? app.stage : "applied" })),
    };
  });
  return { rows, glanceQuestions, hasMustHaves, hasMore: (data ?? []).length > limit, failed: false };
}

function contactKeys(email: string | null, phone: string | null): string[] {
  const keys: string[] = [];
  if (email) keys.push(`e:${email.trim().toLowerCase()}`);
  const digits = phoneKey(phone);
  if (digits) keys.push(`p:${digits}`);
  return keys;
}

export async function getApplication(applicationId: string): Promise<ApplicationDetail | null> {
  if (!UUID.test(applicationId)) return null;
  const ctx = await context();
  if (!ctx) return null;
  const { data, error } = await ctx.admin
    .from("hiring_applications")
    .select(
      `${ROW_COLUMNS}, portfolio_url, answers, ai_recommendation, ai_summary, form_version_id, notes, notes_updated_at, notes_updated_by, cv_text, cv_status, cv_error, cv_read_at,
       opening:hiring_openings!inner(title, work_type, ai_brief_updated_at),
       version:hiring_form_versions(version, kind, questions, source_name)`,
    )
    .eq("id", applicationId)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as AppRow & {
    portfolio_url: string | null;
    answers: Record<string, unknown> | null;
    ai_recommendation: string | null;
    ai_summary: unknown;
    cv_text: string | null;
    cv_status: "ok" | "empty" | "failed" | "unreadable" | null;
    cv_error: string | null;
    cv_read_at: string | null;
    notes: string | null;
    notes_updated_at: string | null;
    notes_updated_by: string | null;
    opening: { title: string; work_type: string; ai_brief_updated_at?: string | null };
    version: { version: number; kind: string; questions: unknown; source_name: string | null } | null;
  };

  // The first admin to open them clears the list's "new" dot.
  if (!row.opened_at) {
    await ctx.admin.from("hiring_applications").update({ opened_at: new Date().toISOString(), opened_by: ctx.userId }).eq("id", applicationId).is("opened_at", null);
  }

  const keys = contactKeys(row.email, row.phone);
  const [files, activity, neighbours, others] = await Promise.all([
    ctx.admin
      .from("files")
      .select("id, name, content_type, size_bytes, uploaded_by, created_at")
      .eq("owner_type", "application")
      .eq("owner_id", applicationId)
      .eq("status", "attached")
      .order("created_at", { ascending: true }),
    ctx.admin
      .from("hiring_activity")
      .select("id, kind, actor_id, from_stage, to_stage, body, created_at")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false })
      .limit(200),
    ctx.admin
      .from("hiring_applications")
      .select("id, submitted_at")
      .eq("opening_id", row.opening_id)
      .order("submitted_at", { ascending: false })
      .limit(LIST_LIMIT),
    keys.length
      ? ctx.admin
          .from("hiring_applications")
          .select("id, email, phone, stage, submitted_at, opening:hiring_openings!inner(title)")
          .eq("organization_id", ctx.orgId)
          .neq("id", applicationId)
          .or(
            [
              row.email ? `email.eq.${encodeFilterValue(row.email.toLowerCase())}` : null,
              row.phone ? `phone.eq.${encodeFilterValue(row.phone)}` : null,
            ]
              .filter(Boolean)
              .join(","),
          )
          .limit(20)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  const actorIds = [
    ...new Set(
      [...(activity.data ?? []).map((entry) => entry.actor_id as string | null), ...(files.data ?? []).map((file) => file.uploaded_by as string | null), row.notes_updated_by].filter(Boolean),
    ),
  ] as string[];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const { data: people } = await ctx.admin.from("profiles").select("id, full_name").in("id", actorIds);
    for (const person of people ?? []) names.set(person.id as string, (person.full_name as string | null) ?? "Someone");
  }

  const questions = row.version ? questionsOf(row.version.questions) : [];
  const order = (neighbours.data ?? []).map((item) => item.id as string);
  const position = order.indexOf(applicationId);
  const versionLabel = row.version
    ? row.version.kind === "import"
      ? `Imported${row.version.source_name ? ` from ${row.version.source_name}` : ""}`
      : `Form version ${row.version.version}`
    : null;

  return {
    id: row.id,
    openingId: row.opening_id,
    openingTitle: row.opening.title,
    workType: row.opening.work_type === "remote" ? "remote" : "onsite",
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    city: row.city,
    channel: row.channel,
    expectedSalary: row.expected_salary === null ? null : Number(row.expected_salary),
    expectedSalaryMax: row.expected_salary_max === null ? null : Number(row.expected_salary_max),
    startWhen: row.start_when,
    portfolioUrl: row.portfolio_url,
    positionType: isPositionType(row.position_type) ? row.position_type : null,
    appliedRole: row.applied_role,
    stage: isStage(row.stage) ? row.stage : "applied",
    rating: row.rating,
    source: row.source as ApplicationDetail["source"],
    submittedAt: row.submitted_at,
    answers: row.answers ?? {},
    questions,
    archived: !!row.archived_at,
    starred: !!row.starred_at,
    campaign: row.campaign ?? null,
    notes: {
      text: row.notes ?? "",
      updatedAt: row.notes_updated_at,
      updatedBy: row.notes_updated_by ? (names.get(row.notes_updated_by) ?? null) : null,
    },
    versionLabel,
    fromImport: row.version?.kind === "import",
    mustFailures: row.must_have_failures ?? [],
    ai: readSavedReview(row.ai_score, row.ai_summary),
    briefUpdatedAt: row.opening.ai_brief_updated_at ?? null,
    cv: {
      found: findCv(questions, row.answers ?? {}, (files.data ?? []).map((file) => ({ id: file.id as string, name: file.name as string }))) !== null,
      status: row.cv_status ?? null,
      text: row.cv_text ?? null,
      error: row.cv_error ?? null,
      readAt: row.cv_read_at ?? null,
    },
    files: (files.data ?? []).map((file) => {
      // A file from the form is the answer to one of its questions; anything else was added by an admin.
      const question = questions.find((item) => item.type === "file" && row.answers?.[item.id] === file.id);
      return {
        id: file.id as string,
        name: file.name as string,
        contentType: file.content_type as string,
        sizeBytes: Number(file.size_bytes),
        questionLabel: question?.label ?? null,
        addedBy: question ? null : file.uploaded_by ? (names.get(file.uploaded_by as string) ?? "An admin") : null,
        createdAt: file.created_at as string,
      };
    }),
    activity: (activity.data ?? []).map(
      (entry): ActivityEntry => ({
        id: entry.id as string,
        kind: entry.kind as ActivityEntry["kind"],
        actorName: entry.actor_id ? (names.get(entry.actor_id as string) ?? null) : null,
        fromStage: entry.from_stage as string | null,
        toStage: entry.to_stage as string | null,
        body: entry.body as string | null,
        createdAt: entry.created_at as string,
      }),
    ),
    others: ((others.data ?? []) as { id: string; stage: string; submitted_at: string; opening: { title: string } }[]).map((other) => ({
      id: other.id,
      openingTitle: other.opening.title,
      stage: isStage(other.stage) ? other.stage : "applied",
      submittedAt: other.submitted_at,
    })),
    previousId: position > 0 ? order[position - 1] : null,
    nextId: position >= 0 && position < order.length - 1 ? order[position + 1] : null,
  };
}

/** A value inside a PostgREST or() filter: quoted, so commas and dots in it are safe. */
function encodeFilterValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** The shared question sets, with the defaults for any not saved yet. */
export async function getSharedSets(): Promise<SharedSet[]> {
  const ctx = await context();
  if (!ctx) return defaultSharedSets();
  const { data } = await ctx.admin.from("hiring_question_sets").select("key, title, questions").eq("organization_id", ctx.orgId);
  const saved = new Map((data ?? []).map((row) => [row.key as string, row]));
  return defaultSharedSets().map((fallback) => {
    const row = saved.get(fallback.key);
    return row ? { key: fallback.key, title: row.title as string, questions: (row.questions as Question[]) ?? [] } : fallback;
  });
}

/** How many roles use each shared set (and have a live form that will need republishing). */
export async function getSharedSetUsage(): Promise<Record<string, number>> {
  const ctx = await context();
  if (!ctx) return {};
  const { data } = await ctx.admin.from("hiring_openings").select("shared_sets, current_version_id, status").eq("organization_id", ctx.orgId).neq("status", "closed");
  const usage: Record<string, number> = {};
  for (const row of data ?? []) for (const key of (row.shared_sets as string[] | null) ?? []) usage[key] = (usage[key] ?? 0) + 1;
  return usage;
}

/** The careers site's look and words (Hiring → Careers site), complete with defaults. */
export async function getSiteSettings(): Promise<{ site: SiteSettings; updatedAt: string | null }> {
  const ctx = await context();
  if (!ctx) return { site: DEFAULT_SITE, updatedAt: null };
  const { data } = await ctx.admin.from("hiring_site").select("settings, updated_at").eq("organization_id", ctx.orgId).maybeSingle();
  return { site: normalizeSite(data?.settings ?? {}), updatedAt: (data?.updated_at as string | undefined) ?? null };
}
