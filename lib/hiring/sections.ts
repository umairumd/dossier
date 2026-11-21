import { answerText, optionsOf, questionIdFor, type Question } from "./schema";

// A Google Form with branches only records answers for the path each
// applicant took. An imported sheet loses the branches, so this works them
// out again from the answers: a question answered almost only by people who
// chose one role (or one position type) belongs to that role's section.
// Pure, so scripts/check-rules.ts checks it.

/** Share of a question's answers that must come from one choice for it to belong to that choice. */
const DOMINANT = 0.95;
/** A question answered by more than this share of everyone is for everyone. */
const EVERYONE = 0.9;
/** Fewer answers than this and nothing can be told. */
const MIN_ANSWERS = 1;

const DRIVERS = ["applied_role", "position_type"] as const;

function filled(value: unknown): boolean {
  return answerText(value).trim() !== "";
}

/**
 * Returns the questions with section headings and conditions added, grouped
 * by the role or position type they belong to. Questions that everyone
 * answered stay where they were. A form that already has sections is
 * returned unchanged.
 */
export function inferSections(questions: Question[], answersList: Record<string, unknown>[]): Question[] {
  if (questions.some((question) => question.type === "section" || question.showIf)) return questions;
  const total = answersList.length;
  if (total < 3) return questions;
  const drivers = DRIVERS.map((id) => questions.find((question) => question.id === id)).filter(
    (question): question is Question => Boolean(question && optionsOf(question).length > 1),
  );
  if (drivers.length === 0) return questions;

  const belongs = new Map<string, { driver: string; value: string }>();
  for (const question of questions) {
    if (question.role === "standard" || question.type === "section") continue;
    const answered = answersList.filter((answers) => filled(answers[question.id]));
    if (answered.length < MIN_ANSWERS || answered.length / total > EVERYONE) continue;
    for (const driver of drivers) {
      const counts = new Map<string, number>();
      for (const answers of answered) {
        const value = answerText(answers[driver.id]).trim();
        if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      const [top] = [...counts].sort((a, b) => b[1] - a[1]);
      if (top && top[1] / answered.length >= DOMINANT && optionsOf(driver).includes(top[0])) {
        belongs.set(question.id, { driver: driver.id, value: top[0] });
        break;
      }
    }
  }
  if (belongs.size === 0) return questions;

  const firstConditional = questions.findIndex((question) => belongs.has(question.id));
  const before: Question[] = [];
  const after: Question[] = [];
  questions.forEach((question, index) => {
    if (belongs.has(question.id)) return;
    (question.role === "standard" || index < firstConditional ? before : after).push(question);
  });

  // Position type sections first (as on the form), then each role in the order it first appears.
  const groups = new Map<string, { driver: string; value: string; questions: Question[] }>();
  const ordered = [...questions].sort((a, b) => {
    const da = belongs.get(a.id)?.driver === "position_type" ? 0 : 1;
    const db = belongs.get(b.id)?.driver === "position_type" ? 0 : 1;
    return da - db;
  });
  for (const question of ordered) {
    const home = belongs.get(question.id);
    if (!home) continue;
    const key = `${home.driver}:${home.value}`;
    const group = groups.get(key) ?? { driver: home.driver, value: home.value, questions: [] };
    group.questions.push(question);
    groups.set(key, group);
  }

  const taken = questions.map((question) => question.id);
  const sectioned: Question[] = [];
  for (const group of groups.values()) {
    const id = questionIdFor(`section ${group.value}`, taken);
    taken.push(id);
    sectioned.push({
      id,
      label: group.driver === "position_type" ? `${group.value} details` : group.value,
      type: "section",
      required: false,
      role: "detail",
      showIf: { questionId: group.driver, values: [group.value] },
    });
    sectioned.push(...group.questions);
  }
  // Questions for everyone that came after the role sections get a heading
  // of their own, so they don't read as part of the last role.
  if (after.length > 0) {
    const id = questionIdFor("section other questions", taken);
    return [...before, ...sectioned, { id, label: "Other questions", type: "section", required: false, role: "detail" }, ...after];
  }
  return [...before, ...sectioned];
}
