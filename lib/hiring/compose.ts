import { positionFromText, standardQuestion, isStandardField, withoutHidden, type PositionType, type Question } from "./schema";

// How a role's form is put together: the shared sets every role uses, the
// sets for the position types it takes, and the role's own questions. Pure,
// so scripts/check-rules.ts checks it.

export const SHARED_SETS = [
  { key: "basics", title: "About you", position: null },
  { key: "full_time", title: "Full-time job details", position: "full_time" },
  { key: "internship", title: "Internship details", position: "internship" },
  { key: "part_time", title: "Part-time details", position: "part_time" },
  { key: "closing", title: "Before you submit", position: null },
] as const satisfies readonly { key: string; title: string; position: PositionType | null }[];

export type SharedSetKey = (typeof SHARED_SETS)[number]["key"];
export const SHARED_SET_KEYS = SHARED_SETS.map((set) => set.key) as SharedSetKey[];

export function isSharedSetKey(value: unknown): value is SharedSetKey {
  return typeof value === "string" && (SHARED_SET_KEYS as string[]).includes(value);
}

export interface SharedSet {
  key: SharedSetKey;
  title: string;
  questions: Question[];
}

/** How applicants see each position type when asked to choose. */
export const POSITION_CHOICE: Record<PositionType, string> = {
  full_time: "Full-time job",
  internship: "Internship",
  part_time: "Part-time",
};

/** What a new organization starts with, matching the old Google Form. */
export function defaultSharedSets(): SharedSet[] {
  const yesNo = (id: string, label: string): Question => ({ id, label, type: "yes_no", required: true, role: "detail" });
  return [
    { key: "basics", title: "About you", questions: (["full_name", "email", "phone", "city", "cv", "channel"] as const).map((id) => standardQuestion(id)) },
    {
      key: "full_time",
      title: "Full-time job details",
      questions: [
        standardQuestion("start_when"),
        yesNo("s_one_year", "Are you comfortable committing to at least 1 year with the company?"),
        standardQuestion("expected_salary"),
        standardQuestion("expected_salary_max"),
      ],
    },
    {
      key: "internship",
      title: "Internship details",
      questions: [
        { id: "s_student", label: "Are you currently a student or a recent graduate?", type: "single_choice", options: ["Student", "Recent graduate", "Neither"], required: true, role: "detail" },
        yesNo("s_office_daily", "Are you available to work from our office on a daily basis?"),
        yesNo("s_three_months", "Are you willing to commit to a minimum 3 month internship?"),
      ],
    },
    { key: "part_time", title: "Part-time details", questions: [] },
    { key: "closing", title: "Before you submit", questions: [{ id: "s_anything_else", label: "Anything else you'd like us to know?", type: "long_text", required: false, role: "detail" }] },
  ];
}

export interface RoleForm {
  title: string;
  positionTypes: PositionType[];
  sharedSets: string[];
  /** The role's own questions. */
  questions: Question[];
  /** How "full-time or internship?" words each choice; a sheet's own words when importing. */
  positionLabels?: Partial<Record<PositionType, string>>;
}

/**
 * A role's whole form: shared basics, "full-time or internship?" when it
 * takes both, each position type's details (shown only for that choice),
 * the role's own questions under its name, then the closing set.
 */
/** The role's own questions, as a tile in the section order. */
export const ROLE_SECTION = "role" as const;
export type SectionKey = SharedSetKey | typeof ROLE_SECTION;

export function isSectionKey(value: unknown): value is SectionKey {
  return value === ROLE_SECTION || isSharedSetKey(value);
}

/** Where a section goes when it's turned on: its usual place among the ones already there. */
const DEFAULT_ORDER: SectionKey[] = ["basics", "full_time", "internship", "part_time", ROLE_SECTION, "closing"];

/**
 * The sections a role's form uses, in the order applicants meet them. The
 * stored list is both which shared sets are on and their order; the role's
 * own questions go before "Before you submit" unless they were placed.
 */
export function sectionOrder(stored: string[]): SectionKey[] {
  const order = [...new Set(stored.filter(isSectionKey))];
  // Before sections could be moved, the stored list only said which were on: use the usual order.
  if (!order.includes(ROLE_SECTION)) return [...order, ROLE_SECTION].sort((a, b) => DEFAULT_ORDER.indexOf(a) - DEFAULT_ORDER.indexOf(b));
  return order;
}

/** Adds a section at its usual place relative to the ones already in the order. */
export function withSection(order: SectionKey[], key: SectionKey): SectionKey[] {
  if (order.includes(key)) return order;
  const rank = DEFAULT_ORDER.indexOf(key);
  const before = order.findIndex((item) => DEFAULT_ORDER.indexOf(item) > rank);
  return before < 0 ? [...order, key] : [...order.slice(0, before), key, ...order.slice(before)];
}

export function composeForm(role: RoleForm, sets: SharedSet[]): Question[] {
  const byKey = new Map(sets.map((set) => [set.key, set]));
  const order = sectionOrder(role.sharedSets);
  const uses = (key: SharedSetKey) => order.includes(key) && (byKey.get(key)?.questions.length ?? 0) > 0;
  const out: Question[] = [];
  const seen = new Set<string>();
  const add = (question: Question) => {
    if (seen.has(question.id)) return;
    seen.add(question.id);
    out.push(question);
  };
  const several = role.positionTypes.length > 1;
  const label = (type: PositionType) => role.positionLabels?.[type] ?? POSITION_CHOICE[type];
  const positionQuestion = () => {
    if (several && !seen.has("position_type")) add({ ...standardQuestion("position_type"), options: role.positionTypes.map(label) });
  };
  let afterBasics = 0;

  for (const key of order) {
    if (key === ROLE_SECTION) {
      if (role.questions.length === 0) continue;
      if (role.questions[0].type !== "section") add({ id: "s_section_role", label: role.title, type: "section", required: false, role: "detail" });
      role.questions.forEach(add);
    } else if (key === "basics" || key === "closing") {
      if (!uses(key)) continue;
      const set = byKey.get(key)!;
      // "About you" opens the form without a heading of its own; anywhere else it gets one.
      if (key === "closing" || out.length > 0) add({ id: `s_section_${key}`, label: set.title, type: "section", required: false, role: "detail" });
      set.questions.forEach(add);
      if (key === "basics") afterBasics = out.length;
    } else {
      const set = byKey.get(key);
      if (!set || !role.positionTypes.includes(key) || !uses(key)) continue;
      // The applicant says which position they want just before the first section that depends on it.
      positionQuestion();
      add({
        id: `s_section_${key}`,
        label: set.title,
        type: "section",
        required: false,
        role: "detail",
        ...(several ? { showIf: { questionId: "position_type", values: [label(key)] } } : {}),
      });
      set.questions.forEach(add);
    }
  }
  // Still asked when no position section is on, so every application records it.
  if (several && !seen.has("position_type")) {
    seen.add("position_type");
    out.splice(afterBasics, 0, { ...standardQuestion("position_type"), options: role.positionTypes.map(label) });
  }
  return withoutHidden(out);
}

const BASICS_FIELDS = new Set(["full_name", "email", "phone", "city", "cv", "channel", "portfolio_url"]);
const FULL_TIME_FIELDS = new Set(["start_when", "expected_salary", "expected_salary_max"]);

export interface SplitSheet {
  /** Shared sets as the sheet asked them. */
  sets: Record<SharedSetKey, Question[]>;
  /** Each role's own questions, by the role's name as answered. */
  roles: Map<string, Question[]>;
}

/**
 * Splits a combined sheet's questions (already grouped into sections by
 * inferSections) into shared sets and each role's own questions.
 */
export function splitCombinedQuestions(questions: Question[]): SplitSheet {
  const sets: Record<SharedSetKey, Question[]> = { basics: [], full_time: [], internship: [], part_time: [], closing: [] };
  const roles = new Map<string, Question[]>();
  let current: { kind: "set"; key: SharedSetKey } | { kind: "role"; name: string } | null = null;
  let passedSections = false;
  for (const question of questions) {
    if (question.type === "section") {
      passedSections = true;
      const condition = question.showIf;
      if (condition?.questionId === "applied_role") current = { kind: "role", name: condition.values[0] };
      else if (condition?.questionId === "position_type") {
        const type = positionFromText(condition.values[0]);
        current = type ? { kind: "set", key: type } : null;
      } else current = null;
      continue;
    }
    if (question.id === "position_type" || question.id === "applied_role") continue;
    if (isStandardField(question.id)) {
      if (FULL_TIME_FIELDS.has(question.id)) sets.full_time.push(question);
      else if (BASICS_FIELDS.has(question.id)) sets.basics.push(question);
      continue;
    }
    if (current?.kind === "role") {
      const list = roles.get(current.name) ?? [];
      list.push(question);
      roles.set(current.name, list);
    } else if (current?.kind === "set") {
      sets[current.key].push(question);
    } else {
      sets[passedSections ? "closing" : "basics"].push(question);
    }
  }
  return { sets, roles };
}

/**
 * A question as it should be asked on the live form: a CV link from a sheet
 * becomes the CV upload, and every question keeps its words and options.
 */
export function toLiveQuestion(question: Question): Question {
  if (question.type === "link" && /\b(resume|cv)\b/i.test(question.label)) return standardQuestion("cv");
  // A sheet's "how did you hear" answers were typed freely ("my brother", "behance.net/…"); the form offers a short list.
  if (question.id === "channel") return standardQuestion("channel");
  return question;
}

const labelKey = (text: string) => text.toLowerCase().replace(/\(optional\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The part of an imported sheet that is this role's own: everything the
 * shared sets already ask (by id, by wording, or as a standard field) is left
 * out, so publishing doesn't ask it twice. Sections left empty are dropped.
 */
export function roleOwnQuestions(imported: Question[], sets: SharedSet[]): Question[] {
  const shared = sets.flatMap((set) => set.questions);
  const ids = new Set(shared.map((question) => question.id));
  const labels = new Set(shared.filter((question) => question.type !== "section").map((question) => labelKey(question.label)));
  const setTitles = new Set(sets.map((set) => labelKey(set.title)));
  const kept = imported.filter((question) => {
    if (question.type === "section") return !setTitles.has(labelKey(question.label));
    if (question.id === "position_type" || question.id === "applied_role") return false;
    if (question.role === "standard" || ids.has(question.id)) return false;
    return !labels.has(labelKey(question.label));
  });
  // Conditions that point at a question no longer here would hide a question forever.
  const keptIds = new Set(kept.map((question) => question.id));
  const tidy = kept.map((question) => {
    if (!question.showIf || keptIds.has(question.showIf.questionId)) return question;
    const { showIf: _dropped, ...rest } = question;
    void _dropped;
    return rest;
  });
  return tidy.filter((question, index) => question.type !== "section" || (tidy[index + 1] && tidy[index + 1].type !== "section"));
}
