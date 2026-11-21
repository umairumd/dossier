// The shape of hiring: stages, openings, questions and answers. Pure (no
// database, no React), so scripts/check-rules.ts checks it on every push and
// the same rules run in the browser, on the server and in the public form.

export const STAGES = [
  { key: "applied", label: "Applied", tone: "info" },
  { key: "reviewed", label: "Reviewed", tone: "ok" },
  { key: "shortlisted", label: "Shortlisted", tone: "warn" },
  { key: "second_priority", label: "Second priority", tone: "info" },
  { key: "interviewed", label: "Interviewed", tone: "severe" },
  { key: "hired", label: "Hired", tone: "leave" },
  { key: "rejected", label: "Rejected", tone: "danger" },
] as const;

export type Stage = (typeof STAGES)[number]["key"];
export type StageTone = (typeof STAGES)[number]["tone"];

export function isStage(value: unknown): value is Stage {
  return STAGES.some((stage) => stage.key === value);
}

export function stageLabel(stage: string): string {
  return STAGES.find((item) => item.key === stage)?.label ?? stage;
}

export function stageTone(stage: string): StageTone {
  return STAGES.find((item) => item.key === stage)?.tone ?? "info";
}

export const POSITION_TYPES = {
  full_time: "Full-time",
  internship: "Internship",
  part_time: "Part-time",
} as const;
export type PositionType = keyof typeof POSITION_TYPES;

export function isPositionType(value: unknown): value is PositionType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(POSITION_TYPES, value);
}

export function positionTypeLabel(value: string | null | undefined): string {
  return isPositionType(value) ? POSITION_TYPES[value] : "";
}

export const WORK_TYPES = { onsite: "On-site", remote: "Remote" } as const;
export type WorkType = keyof typeof WORK_TYPES;

export const OPENING_STATUSES = {
  draft: "Draft",
  open: "Open",
  paused: "Paused",
  closed: "Closed",
} as const;
export type OpeningStatus = keyof typeof OPENING_STATUSES;

export const QUESTION_TYPES = {
  section: "Section heading",
  short_text: "Short text",
  long_text: "Long text",
  single_choice: "Single choice",
  multi_choice: "Multiple choice",
  yes_no: "Yes / No",
  number: "Number",
  link: "Link",
  email: "Email",
  phone: "Phone",
  date: "Date",
  file: "File upload",
} as const;
export type QuestionType = keyof typeof QUESTION_TYPES;

/**
 * How a question is used. Standard questions fill a column of their own,
 * the same on every opening. Glance answers are columns in the applicants
 * table. Must-haves flag answers you don't accept. Detail answers are shown
 * on the applicant's page only.
 */
export const QUESTION_ROLES = {
  standard: "Standard",
  glance: "Glance",
  must: "Must-have",
  detail: "Detail",
} as const;
export type QuestionRole = keyof typeof QUESTION_ROLES;

export interface Question {
  id: string;
  label: string;
  help?: string;
  type: QuestionType;
  options?: string[];
  required: boolean;
  role: QuestionRole;
  /** Must-haves only: the answers that pass. */
  accepted?: string[];
  /**
   * Shown only when an earlier question was answered with one of these
   * values (the on-site form's "Internship" or "Assistant HR" sections). On
   * a section heading it applies to every question until the next heading.
   */
  showIf?: { questionId: string; values: string[] };
  /** Kept in the builder but not asked. On a section heading it hides the whole section. */
  hidden?: boolean;
}

/** Standard fields: a question id that is also an application column. */
export const STANDARD_FIELDS = {
  full_name: { label: "Full name", type: "short_text", required: true },
  email: { label: "Email address", type: "email", required: true },
  phone: { label: "WhatsApp number", type: "phone", required: true },
  city: { label: "City", type: "short_text", required: true },
  cv: { label: "CV", type: "file", required: true },
  expected_salary: { label: "Minimum monthly salary expectancy (PKR)", type: "number", required: true },
  expected_salary_max: { label: "Maximum monthly salary expectancy (PKR)", type: "number", required: true },
  start_when: {
    label: "When can you start?",
    type: "single_choice",
    required: true,
    options: ["Immediately", "Within 2 weeks", "Within a month", "More than a month"],
  },
  channel: {
    label: "How did you hear about us?",
    type: "single_choice",
    required: false,
    options: ["LinkedIn", "Facebook", "Instagram", "WhatsApp", "A friend or referral", "Job website", "Other"],
  },
  portfolio_url: { label: "Portfolio link", type: "link", required: false },
  position_type: {
    label: "What type of position are you applying for?",
    type: "single_choice",
    required: true,
    options: ["Full-time job", "Internship"],
  },
  applied_role: {
    label: "Which role are you applying for?",
    type: "single_choice",
    required: true,
    options: ["Graphic Designer", "Web Developer", "Content Writer"],
  },
} as const satisfies Record<
  string,
  { label: string; type: QuestionType; required: boolean; options?: readonly string[] }
>;
export type StandardField = keyof typeof STANDARD_FIELDS;

export function isStandardField(id: string): id is StandardField {
  return Object.prototype.hasOwnProperty.call(STANDARD_FIELDS, id);
}

/** Standard fields every form must ask. */
export const REQUIRED_STANDARD: StandardField[] = ["full_name", "email", "phone"];

/** The standard section a new opening starts with. Portfolio is added when a role needs it. */
export function defaultQuestions(): Question[] {
  const ids: StandardField[] = ["full_name", "email", "phone", "city", "cv", "expected_salary", "start_when", "channel"];
  return ids.map((id) => standardQuestion(id));
}

export function standardQuestion(id: StandardField): Question {
  const field = STANDARD_FIELDS[id];
  return {
    id,
    label: field.label,
    type: field.type,
    required: field.required,
    role: "standard",
    ...("options" in field ? { options: [...field.options] } : {}),
  };
}

export const LIMITS = {
  questions: 60,
  importQuestions: 160,
  label: 300,
  help: 500,
  options: 30,
  option: 200,
  shortText: 500,
  longText: 5000,
  link: 500,
};

const CHOICE_TYPES: QuestionType[] = ["single_choice", "multi_choice", "yes_no"];
export const YES_NO = ["Yes", "No"];

/** A position type from an answer's words: "Full-time job" is full-time. */
export function positionFromText(text: string | null | undefined): PositionType | null {
  const value = (text ?? "").toLowerCase();
  if (/intern/.test(value)) return "internship";
  if (/part/.test(value)) return "part_time";
  if (/full|job/.test(value)) return "full_time";
  return null;
}

export function hasOptions(type: QuestionType): boolean {
  return type === "single_choice" || type === "multi_choice";
}

/** The answers a question offers: its options, or Yes and No. */
export function optionsOf(question: Pick<Question, "type" | "options">): string[] {
  if (question.type === "yes_no") return YES_NO;
  return hasOptions(question.type) ? (question.options ?? []) : [];
}

/** Only questions with set answers can be must-haves. */
export function canBeMustHave(type: QuestionType): boolean {
  return CHOICE_TYPES.includes(type);
}

const ID = /^[a-z][a-z0-9_]{0,39}$/;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** A short id from a question's words, unique among `taken`. */
export function questionIdFor(label: string, taken: Iterable<string>, prefix = "q"): string {
  const used = new Set(taken);
  const base =
    `${prefix}_` +
    (label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .split("_")
      .filter(Boolean)
      .slice(0, 4)
      .join("_")
      .slice(0, 30) || "question");
  let id = base;
  for (let n = 2; used.has(id) || isStandardField(id); n += 1) id = `${base}_${n}`;
  return id;
}

export type QuestionsResult = { ok: true; questions: Question[] } | { ok: false; error: string };

/**
 * Checks a form sent from the browser and returns it cleaned. Every rule a
 * form must follow is here: the server never stores a question that breaks
 * one, whatever the editor sent.
 */
export function normalizeQuestions(
  input: unknown,
  options: { forPublish?: boolean; before?: Question[]; /** A whole imported sheet, with every role's questions, can be longer than one form. */ max?: number } = {},
): QuestionsResult {
  if (!Array.isArray(input)) return { ok: false, error: "The form couldn't be read." };
  const max = Math.min(options.max ?? LIMITS.questions, LIMITS.importQuestions);
  if (input.length > max) return { ok: false, error: `A form can have up to ${max} questions.` };
  const seen = new Set<string>();
  const questions: Question[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "The form couldn't be read." };
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : "";
    if (!ID.test(id) || seen.has(id)) return { ok: false, error: "Two questions share an id. Reload and try again." };
    seen.add(id);
    const type = item.type as QuestionType;
    if (typeof type !== "string" || !Object.prototype.hasOwnProperty.call(QUESTION_TYPES, type)) return { ok: false, error: "A question has an unknown type." };
    const label = clean(item.label, LIMITS.label);
    if (!label) return { ok: false, error: "Every question needs its words." };
    const help = clean(item.help, LIMITS.help);
    let role = item.role as QuestionRole;
    if (typeof role !== "string" || !Object.prototype.hasOwnProperty.call(QUESTION_ROLES, role)) role = "detail";

    if (isStandardField(id)) {
      // A standard field keeps its type: its column depends on it.
      if (STANDARD_FIELDS[id].type !== type) return { ok: false, error: `"${label}" must stay a ${QUESTION_TYPES[STANDARD_FIELDS[id].type]} question.` };
      role = "standard";
    } else if (role === "standard") {
      role = "detail";
    }

    if (type === "section") role = "detail";
    const question: Question = { id, label, type, required: type !== "section" && item.required === true, role };
    if (help) question.help = help;
    const condition = item.showIf as { questionId?: unknown; values?: unknown } | undefined;
    if (condition && typeof condition === "object" && typeof condition.questionId === "string") {
      // A condition may point to an earlier question here or in the questions asked before these (shared sets).
      const source = [...(options.before ?? []), ...questions].find((earlier) => earlier.id === condition.questionId);
      if (!source || !canBeMustHave(source.type)) return { ok: false, error: `"${label}" depends on a question that must come before it and have set answers.` };
      const offered = optionsOf(source);
      const values = (Array.isArray(condition.values) ? condition.values : []).filter((value): value is string => typeof value === "string" && offered.includes(value));
      if (values.length === 0) return { ok: false, error: `Choose which answers show "${label}".` };
      question.showIf = { questionId: source.id, values: [...new Set(values)] };
    }
    if (REQUIRED_STANDARD.includes(id as StandardField)) question.required = true;
    else if (item.hidden === true) question.hidden = true;

    if (hasOptions(type)) {
      const list = Array.isArray(item.options) ? item.options : [];
      const opts: string[] = [];
      for (const option of list) {
        const text = clean(option, LIMITS.option);
        if (text && !opts.includes(text)) opts.push(text);
      }
      if (opts.length === 0) return { ok: false, error: `"${label}" needs at least one option.` };
      if (opts.length > LIMITS.options) return { ok: false, error: `"${label}" can have up to ${LIMITS.options} options.` };
      question.options = opts;
    }

    if (role === "must") {
      if (!canBeMustHave(type)) {
        question.role = "detail";
      } else {
        const offered = optionsOf(question);
        const accepted = (Array.isArray(item.accepted) ? item.accepted : []).filter(
          (value): value is string => typeof value === "string" && offered.includes(value),
        );
        if (accepted.length === 0) return { ok: false, error: `Choose which answers pass for "${label}".` };
        question.accepted = [...new Set(accepted)];
      }
    }
    questions.push(question);
  }

  if (options.forPublish) {
    for (const id of REQUIRED_STANDARD) {
      if (!seen.has(id)) return { ok: false, error: `The form must ask for ${STANDARD_FIELDS[id].label.toLowerCase()}.` };
    }
  }
  return { ok: true, questions };
}

/**
 * The questions applicants are actually given: hidden questions go, so do
 * questions under a hidden section, and so do questions that depend on one
 * that went (they could never be shown).
 */
export function withoutHidden(questions: Question[]): Question[] {
  const kept: Question[] = [];
  const keptIds = new Set<string>();
  let sectionHidden = false;
  for (const question of questions) {
    if (question.type === "section") sectionHidden = question.hidden === true;
    if (sectionHidden || question.hidden) continue;
    if (question.showIf && !keptIds.has(question.showIf.questionId)) continue;
    kept.push(question);
    keptIds.add(question.id);
  }
  // A heading left with nothing under it is dropped too.
  return kept.filter((question, index) => question.type !== "section" || (kept[index + 1] !== undefined && kept[index + 1].type !== "section"));
}

export type AnswerValue = string | string[] | number | null;

/** An answer as text, for tables, exports and the applicant page. */
export function answerText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
  if (typeof value === "object") return "";
  return String(value);
}

/**
 * The questions an applicant is actually asked, given their answers so far:
 * a question whose condition isn't met, or that sits under a section whose
 * condition isn't met, is skipped (and so is its answer).
 */
export function activeQuestions(questions: Question[], answers: Record<string, unknown>): Question[] {
  const shown = new Set<string>();
  const passes = (question: Question) => {
    if (!question.showIf) return true;
    if (!shown.has(question.showIf.questionId)) return false;
    const value = answers[question.showIf.questionId];
    const given = Array.isArray(value) ? value.map(String) : value === null || value === undefined ? [] : [String(value)];
    return given.some((item) => question.showIf!.values.includes(item));
  };
  const active: Question[] = [];
  let sectionOpen = true;
  for (const question of questions) {
    if (question.type === "section") {
      sectionOpen = passes(question);
      if (sectionOpen) active.push(question);
      continue;
    }
    if (!sectionOpen || !passes(question)) continue;
    shown.add(question.id);
    active.push(question);
  }
  return active;
}

/** Must-have questions this application's answers did not pass. */
export function mustHaveFailures(questions: Question[], answers: Record<string, unknown>): string[] {
  const failed: string[] = [];
  for (const question of activeQuestions(questions, answers)) {
    if (question.role !== "must" || !question.accepted?.length) continue;
    const value = answers[question.id];
    const given = Array.isArray(value) ? value.map(String) : value === null || value === undefined || value === "" ? [] : [String(value)];
    // A multiple-choice must-have passes when any accepted answer was picked.
    const pass = given.some((item) => question.accepted!.includes(item));
    if (!pass) failed.push(question.id);
  }
  return failed;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isLink(value: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(value);
}

/** A link safe to put in an href: http or https only, else null. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!isLink(text)) {
    // "behance.net/someone" without a scheme: treat it as https.
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return `https://${text}`;
    return null;
  }
  return text;
}

export type AnswersResult =
  | { ok: true; answers: Record<string, AnswerValue>; failures: string[] }
  | { ok: false; errors: Record<string, string> };

/**
 * Checks answers against the questions they answer. Files are not answers
 * here: the caller handles file questions (they arrive as uploads).
 */
export function validateAnswers(questions: Question[], raw: Record<string, unknown>): AnswersResult {
  const answers: Record<string, AnswerValue> = {};
  const errors: Record<string, string> = {};
  for (const question of activeQuestions(questions, raw)) {
    if (question.type === "file" || question.type === "section") continue;
    const value = raw[question.id];
    const empty =
      value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);
    if (empty) {
      if (question.required) errors[question.id] = "This question is required.";
      continue;
    }
    switch (question.type) {
      case "short_text":
      case "long_text": {
        const max = question.type === "short_text" ? LIMITS.shortText : LIMITS.longText;
        const text = typeof value === "string" ? value.trim() : "";
        if (!text) errors[question.id] = "Write an answer.";
        else if (text.length > max) errors[question.id] = `Keep it under ${max.toLocaleString("en-US")} characters.`;
        else answers[question.id] = text;
        break;
      }
      case "email": {
        const text = typeof value === "string" ? value.trim().toLowerCase() : "";
        if (!EMAIL.test(text) || text.length > 254) errors[question.id] = "Enter a valid email address.";
        else answers[question.id] = text;
        break;
      }
      case "phone": {
        const text = typeof value === "string" ? value.trim() : "";
        const digits = text.replace(/\D/g, "");
        if (digits.length < 7 || digits.length > 15 || !/^[+\d\s()-]+$/.test(text)) errors[question.id] = "Enter a valid phone number.";
        else answers[question.id] = text.slice(0, 40);
        break;
      }
      case "number": {
        const text = String(value).replace(/,/g, "").trim();
        const number = Number(text);
        if (!text || !Number.isFinite(number) || number < 0 || number > 1e10) errors[question.id] = "Enter a number.";
        else answers[question.id] = number;
        break;
      }
      case "link": {
        const href = safeHref(value);
        if (!href || href.length > LIMITS.link) errors[question.id] = "Enter a link starting with https://";
        else answers[question.id] = href;
        break;
      }
      case "date": {
        const text = typeof value === "string" ? value.trim() : "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) errors[question.id] = "Choose a date.";
        else answers[question.id] = text;
        break;
      }
      case "single_choice":
      case "yes_no": {
        const text = typeof value === "string" ? value : "";
        if (!optionsOf(question).includes(text)) errors[question.id] = "Choose one of the options.";
        else answers[question.id] = text;
        break;
      }
      case "multi_choice": {
        const list = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
        const offered = optionsOf(question);
        const picked = [...new Set(list)].filter((item) => offered.includes(item));
        if (picked.length === 0 || picked.length !== list.length) errors[question.id] = "Choose from the options.";
        else answers[question.id] = picked;
        break;
      }
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, answers, failures: mustHaveFailures(questions, answers) };
}

/** The standard columns an application gets from its answers. */
export function standardColumns(answers: Record<string, unknown>): {
  full_name: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  channel: string | null;
  expected_salary: number | null;
  expected_salary_max: number | null;
  start_when: string | null;
  portfolio_url: string | null;
  applied_role: string | null;
  position_type: PositionType | null;
} {
  const text = (key: string, max: number) => {
    const value = answerText(answers[key]).trim();
    return value ? value.slice(0, max) : null;
  };
  // Only clear PKR amounts go in the salary columns; anything else stays as the applicant wrote it.
  const salary = parseSalary(answerText(answers.expected_salary));
  const salaryMax = parseSalary(answerText(answers.expected_salary_max));
  const pkr = (parsed: ParsedSalary) => parsed.clear && parsed.currency === "PKR";
  const min = pkr(salary) ? salary.min : null;
  const max = pkr(salaryMax) ? (salaryMax.max ?? salaryMax.min) : pkr(salary) ? salary.max : null;
  return {
    full_name: text("full_name", 160) ?? "Unnamed applicant",
    email: text("email", 254)?.toLowerCase() ?? null,
    phone: text("phone", 40),
    city: text("city", 120),
    channel: text("channel", 80),
    expected_salary: min,
    expected_salary_max: max !== null && min !== null && max < min ? null : max,
    start_when: text("start_when", 120),
    portfolio_url: safeHref(answers.portfolio_url)?.slice(0, 500) ?? null,
    applied_role: text("applied_role", 120),
    position_type: positionFromText(answerText(answers.position_type)),
  };
}

export interface ParsedSalary {
  min: number | null;
  max: number | null;
  /** PKR unless the answer names another currency. */
  currency: string;
  /** "50k+", "above 50k", "at least 45k". */
  orMore: boolean;
  /** A number we can trust as a monthly amount. False for "negotiable", "500" with no currency, and so on. */
  clear: boolean;
}

const CURRENCIES: [RegExp, string][] = [
  [/\$|\busd\b|dollar/, "USD"],
  [/€|\beur\b|euro/, "EUR"],
  [/£|\bgbp\b|pound/, "GBP"],
  [/₹|\binr\b|indian/, "INR"],
  [/₦|\bngn\b|naira/, "NGN"],
  [/\begp\b|egyptian/, "EGP"],
  [/\bbdt\b|taka/, "BDT"],
];

const UNIT: Record<string, number> = { k: 1e3, thousand: 1e3, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, m: 1e6 };

/**
 * Reads a salary the way people type it: "50k", "70k to 80k", "50-60k",
 * "1 lac", "100,000 PKR- 150,000 PKR", "$460 - 570", "50000.0". Amounts are
 * per month as asked; a bare number under 1,000 with no currency is left
 * unclear rather than guessed (500 could be dollars or thousands).
 */
export function parseSalary(input: string): ParsedSalary {
  const text = input.toLowerCase().replace(/\s+/g, " ").trim();
  const none: ParsedSalary = { min: null, max: null, currency: "PKR", orMore: false, clear: false };
  if (!text) return none;
  // The first currency named wins: "$250 / 25000 bdt" is dollars.
  let currency = "PKR";
  let at = Infinity;
  for (const [pattern, code] of CURRENCIES) {
    const found = text.search(pattern);
    if (found >= 0 && found < at) {
      at = found;
      currency = code;
    }
  }
  const tokens = [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lacs|lakhs|lac|lakh|m)?\b/g)].map((match) => ({
    value: Number(match[1].replace(/,/g, "")),
    unit: match[2] ? UNIT[match[2]] : null,
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
  if (tokens.length === 0 || !Number.isFinite(tokens[0].value)) return { ...none, currency };
  const first = tokens[0];
  // A second amount only counts as the top of a range when nothing but a dash or "to" separates them.
  const second = tokens[1] && /^\s*(?:pkr|rs\.?|usd|\$)?\s*(?:-|–|—|to|~)?\s*(?:pkr|rs\.?|usd|\$)?\s*$/.test(text.slice(first.end, tokens[1].start)) ? tokens[1] : null;
  // "50-60k": the unit on the second applies to a small first.
  const firstUnit = first.unit ?? (second?.unit && first.value < 1000 ? second.unit : 1);
  let min = first.value * firstUnit;
  let max = second ? second.value * (second.unit ?? (first.unit && second.value < 1000 ? first.unit : 1)) : null;
  if (max !== null && max < min) [min, max] = [max, min];
  if (max === min) max = null;
  const orMore = /\+|above|at ?least|minimum|or more/.test(text);
  const unitGiven = first.unit !== null || (second?.unit ?? null) !== null;
  const clear = min >= 1 && min < 1e9 && (currency !== "PKR" || unitGiven || min >= 1000);
  return { min, max, currency, orMore, clear };
}

/** Phone digits only, last 10, so 0300 1234567 and +92 300 1234567 match. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : null;
}

/** A slug for a careers address: lowercase words joined by dashes. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function isSlug(value: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length >= 2 && value.length <= 60;
}

/**
 * One cell of a CSV export. Quoted when needed, and a cell a spreadsheet
 * would run as a formula (= + - @ or a tab first) gets a leading quote mark,
 * so an applicant's answer can never run in someone's Excel.
 */
export function csvCell(value: unknown): string {
  let text = answerText(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
