import {
  STANDARD_FIELDS,
  positionFromText,
  STAGES,
  questionIdFor,
  standardQuestion,
  type PositionType,
  type Question,
  type QuestionRole,
  type QuestionType,
  type Stage,
  type StandardField,
} from "./schema";
import { inferSections } from "./sections";

// Bringing old applicants in from a sheet: a Google Form's responses or a
// Notion export (.xlsx or .csv). Pure: the browser reads the file, these
// functions guess what each column is, the person checks the guesses, and
// buildImport turns the rows into applications and the questions they
// answered. The server checks everything again before saving.

export const MAX_IMPORT_ROWS = 3000;
export const MAX_IMPORT_COLUMNS = 80;

export type ColumnTarget =
  | { kind: "standard"; field: StandardField }
  | { kind: "submitted_at" }
  | { kind: "stage" }
  | { kind: "rating" }
  | { kind: "note" }
  | { kind: "question"; type: QuestionType; role: Exclude<QuestionRole, "standard">; accepted?: string[] }
  | { kind: "ignore"; reason?: string };

export interface ColumnPlan {
  index: number;
  header: string;
  target: ColumnTarget;
  /** The first non-empty value, to show beside the guess. */
  sample: string;
}

function words(header: string): string {
  return header
    .toLowerCase()
    .replace(/[“”"'’(),.:?!/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NUMBER = /^-?\d{1,3}(,\d{3})*(\.\d+)?$|^-?\d+(\.\d+)?$/;

/** What a column's header and values suggest it is. */
export function guessColumn(header: string, values: string[]): ColumnTarget {
  const h = words(header);
  const filled = values.map((value) => value.trim()).filter(Boolean);
  if (filled.length === 0) return { kind: "ignore", reason: "empty" };

  if (/^(timestamp|date applied|submitted|submitted at|applied on|created time)$/.test(h)) return { kind: "submitted_at" };
  if (/^(full name|name|candidate name|applicant name|your name)$/.test(h)) return { kind: "standard", field: "full_name" };
  if (/\bemail\b/.test(h)) return { kind: "standard", field: "email" };
  if (/\b(whatsapp|phone|mobile|contact number)\b/.test(h)) return { kind: "standard", field: "phone" };
  if (/^(city|your city|location)$/.test(h)) return { kind: "standard", field: "city" };
  // A range asked as two questions: minimum and maximum.
  if (/\b(salary|compensation)\b/.test(h)) return { kind: "standard", field: /\b(max|maximum)\b/.test(h) ? "expected_salary_max" : "expected_salary" };
  if (/when can you start/.test(h)) return { kind: "standard", field: "start_when" };
  // "Portfolio link" is the standard field; "Portfolio work" (uploaded files) stays a question.
  if (/portfolio link|^portfolio$/.test(h)) return { kind: "standard", field: "portfolio_url" };
  if (/^source$|how did you hear/.test(h)) return { kind: "standard", field: "channel" };
  if (/^(status|stage)$/.test(h)) return { kind: "stage" };
  if (/^rating\b/.test(h)) return { kind: "rating" };
  if (/^notes?$/.test(h)) return { kind: "note" };
  if (/^position type$|what type of position/.test(h)) return { kind: "standard", field: "position_type" };
  if (/^role$|which role|confirm the role|role applied/.test(h)) return { kind: "standard", field: "applied_role" };

  return { kind: "question", type: guessType(h, filled), role: "detail" };
}

function guessType(header: string, filled: string[]): QuestionType {
  if (/\b(resume|cv)\b/.test(header) || filled.every((value) => /^https?:\/\//i.test(value))) return "link";
  if (filled.every((value) => NUMBER.test(value))) return "number";
  const longest = Math.max(...filled.map((value) => value.length));
  const average = filled.reduce((sum, value) => sum + value.length, 0) / filled.length;
  if (average > 90 || longest > 400) return "long_text";
  const distinct = new Set(filled);
  if (filled.length >= 4 && distinct.size <= 8 && longest <= 80) {
    const lower = [...distinct].map((value) => value.toLowerCase());
    if (lower.every((value) => value === "yes" || value === "no")) return "yes_no";
    return "single_choice";
  }
  // Multiple choice: answers made of the same few comma-separated parts.
  if (filled.length >= 4 && filled.some((value) => value.includes(", "))) {
    const parts = new Set(filled.flatMap((value) => value.split(", ").map((part) => part.trim())));
    if (parts.size <= 15 && [...parts].every((part) => part.length <= 80)) return "multi_choice";
  }
  return average > 60 ? "long_text" : "short_text";
}

/**
 * A first guess for every column. A Google Form that collects emails has
 * its own "Email Address" column beside the one the applicant typed: the
 * later one is kept and the earlier one ignored. Other standard fields can
 * come from more than one column (the role asked in two sections): each row
 * takes the first one answered.
 */
export function suggestMapping(headers: string[], rows: string[][]): ColumnPlan[] {
  const plans = headers.slice(0, MAX_IMPORT_COLUMNS).map((header, index) => {
    const values = rows.map((row) => row[index] ?? "");
    const sample = values.find((value) => value.trim())?.trim() ?? "";
    return { index, header: header.trim() || `Column ${index + 1}`, target: guessColumn(header, values), sample };
  });
  const lastFor = new Map<string, number>();
  for (const plan of plans) {
    const key = targetKey(plan.target);
    if (key) lastFor.set(key, plan.index);
  }
  return plans.map((plan) => {
    const key = targetKey(plan.target);
    return key && lastFor.get(key) !== plan.index ? { ...plan, target: { kind: "ignore", reason: "duplicate" } } : plan;
  });
}

/** Targets that can only be used once. */
function targetKey(target: ColumnTarget): string | null {
  if (target.kind === "standard") return target.field === "email" ? "standard:email" : null;
  if (["submitted_at", "stage", "rating", "note"].includes(target.kind)) return target.kind;
  return null;
}

/** Problems with a plan that would stop an import. */
export function planProblems(plans: ColumnPlan[]): string[] {
  const problems: string[] = [];
  const keys = new Map<string, number>();
  const fields = new Set<string>();
  for (const plan of plans) {
    const key = targetKey(plan.target);
    if (key) keys.set(key, (keys.get(key) ?? 0) + 1);
    if (plan.target.kind === "standard") fields.add(plan.target.field);
  }
  if (!fields.has("full_name")) problems.push("Choose the column with the applicant's name.");
  if (!fields.has("email") && !fields.has("phone")) problems.push("Choose the email or phone column, so repeat applicants can be recognised.");
  for (const [key, count] of keys) if (count > 1) problems.push(`Two columns are set to ${targetLabel(key)}. Keep one.`);
  return problems;
}

function targetLabel(key: string): string {
  if (key.startsWith("standard:")) return STANDARD_FIELDS[key.slice(9) as StandardField]?.label ?? key;
  return { submitted_at: "Applied at", stage: "Stage", rating: "Rating", note: "Notes" }[key] ?? key;
}

/** A stage from a sheet's status words; unknown words start as Applied. */
export function stageFromText(text: string): Stage {
  const value = words(text);
  if (!value) return "applied";
  const exact = STAGES.find((stage) => words(stage.label) === value || stage.key === value.replace(/ /g, "_"));
  if (exact) return exact.key;
  if (/^interview/.test(value)) return "interviewed";
  if (/^short ?list/.test(value)) return "shortlisted";
  if (/^review/.test(value)) return "reviewed";
  if (/^(reject|declin|not selected)/.test(value)) return "rejected";
  if (/^(hire|offer accepted|joined)/.test(value)) return "hired";
  if (/second/.test(value)) return "second_priority";
  return "applied";
}


/**
 * A sheet's date as a moment. "2026-04-14 20:10:04" (our sheet reader) and
 * "May 3, 2026 11:46 PM" (Notion) are read in the browser's time zone,
 * which is the time zone the sheet was filled in. Null when unreadable.
 */
export function parseSheetDate(text: string): string | null {
  const value = text.trim();
  if (!value) return null;
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  let date: Date;
  if (iso) {
    const [, day, hh = "0", mm = "0", ss = "0"] = iso;
    date = new Date(`${day}T${hh.padStart(2, "0")}:${mm}:${ss.padStart(2, "0")}`);
  } else {
    // d/m/yyyy as Google Sheets in Pakistan writes it.
    const dmy = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    date = dmy
      ? new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), Number(dmy[4] ?? 0), Number(dmy[5] ?? 0), Number(dmy[6] ?? 0))
      : new Date(value);
  }
  const time = date.getTime();
  if (Number.isNaN(time) || time < Date.UTC(2000, 0, 1) || time > Date.now() + 86400000) return null;
  return date.toISOString();
}

/** A short, stable fingerprint of a row's key parts, for skipping rows imported before. */
export function rowKey(parts: string[]): string {
  // FNV-1a, 2 x 32 bits: enough to tell rows apart, no crypto needed.
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (const char of parts.map((part) => part.trim().toLowerCase()).join("|")) {
    const code = char.charCodeAt(0);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `import:${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

export interface ImportedApplication {
  sourceRef: string;
  submittedAt: string | null;
  stage: Stage;
  rating: number | null;
  note: string | null;
  positionType: PositionType | null;
  answers: Record<string, string | string[] | number>;
}

export interface ImportPlanResult {
  questions: Question[];
  applications: ImportedApplication[];
  /** Rows with no name and no contact, left out. */
  skipped: number;
}

/** Turns checked column choices and the sheet's rows into what will be saved. */
export function buildImport(plans: ColumnPlan[], rows: string[][]): ImportPlanResult {
  const questions: Question[] = [];
  const idFor = new Map<number, string>();
  for (const plan of plans) {
    const target = plan.target;
    if (target.kind === "standard") {
      if (!questions.some((question) => question.id === target.field)) questions.push(standardQuestion(target.field));
      idFor.set(plan.index, target.field);
    } else if (target.kind === "question") {
      const id = questionIdFor(plan.header, questions.map((question) => question.id));
      const values = rows.map((row) => (row[plan.index] ?? "").trim()).filter(Boolean);
      const question: Question = { id, label: plan.header.slice(0, 300), type: target.type, required: false, role: target.role };
      if (target.type === "single_choice" || target.type === "multi_choice") {
        const parts = target.type === "multi_choice" ? values.flatMap((value) => value.split(", ")) : values;
        question.options = [...new Set(parts.map((part) => part.trim().slice(0, 200)).filter(Boolean))].slice(0, 30);
        if (question.options.length === 0) question.type = "short_text";
      }
      if (target.role === "must") {
        const offered = question.type === "yes_no" ? ["Yes", "No"] : (question.options ?? []);
        const accepted = (target.accepted ?? []).filter((value) => offered.includes(value));
        if (accepted.length > 0) question.accepted = accepted;
        else question.role = "detail";
      }
      questions.push(question);
      idFor.set(plan.index, id);
    }
  }

  // Imported choice fields offer what people actually answered.
  for (const question of questions) {
    if (question.role !== "standard" || question.type !== "single_choice") continue;
    const columns = [...idFor].filter(([, id]) => id === question.id).map(([index]) => index);
    const seen = [...new Set(rows.flatMap((row) => columns.map((index) => (row[index] ?? "").trim())).filter(Boolean))];
    if (seen.length) question.options = seen.slice(0, 30).map((value) => value.slice(0, 200));
  }

  const find = (kind: ColumnTarget["kind"]) => plans.find((plan) => plan.target.kind === kind)?.index;
  const at = { submitted: find("submitted_at"), stage: find("stage"), rating: find("rating"), note: find("note") };
  const applications: ImportedApplication[] = [];
  let skipped = 0;
  for (const row of rows.slice(0, MAX_IMPORT_ROWS)) {
    const answers: ImportedApplication["answers"] = {};
    for (const [index, id] of idFor) {
      const raw = (row[index] ?? "").trim();
      // Two columns for one field: the first answered one wins.
      if (!raw || answers[id] !== undefined) continue;
      const question = questions.find((item) => item.id === id)!;
      if (question.type === "multi_choice") answers[id] = raw.split(", ").map((part) => part.trim()).filter(Boolean);
      else if (question.type === "yes_no") answers[id] = /^y/i.test(raw) ? "Yes" : /^n/i.test(raw) ? "No" : raw;
      else if (question.type === "number" && NUMBER.test(raw)) answers[id] = Number(raw.replace(/,/g, ""));
      else answers[id] = raw.slice(0, 5000);
    }
    const name = String(answers.full_name ?? "").trim();
    const contact = String(answers.email ?? answers.phone ?? "").trim();
    if (!name && !contact) {
      skipped += 1;
      continue;
    }
    if (!name) answers.full_name = contact;
    const submittedText = at.submitted !== undefined ? (row[at.submitted] ?? "") : "";
    const ratingText = at.rating !== undefined ? (row[at.rating] ?? "").trim() : "";
    const rating = ratingText ? Math.round(Number(ratingText)) : NaN;
    applications.push({
      sourceRef: rowKey([submittedText, String(answers.email ?? ""), String(answers.phone ?? ""), name]),
      submittedAt: parseSheetDate(submittedText),
      stage: at.stage !== undefined ? stageFromText(row[at.stage] ?? "") : "applied",
      rating: Number.isFinite(rating) && rating >= 1 && rating <= 10 ? rating : null,
      note: at.note !== undefined ? (row[at.note] ?? "").trim().slice(0, 4000) || null : null,
      positionType: positionFromText(String(answers.position_type ?? "")),
      answers,
    });
  }
  // Put the form's branches back: each role's questions under its own section.
  const organized = inferSections(
    questions,
    applications.map((application) => application.answers),
  );
  return { questions: organized, applications, skipped };
}
