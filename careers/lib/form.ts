import type { Question } from "./dossier";

// Which questions an applicant is asked, given their answers so far: a
// question whose condition isn't met, or that sits under a section whose
// condition isn't met, is skipped. Mirrors activeQuestions in Dossier's
// lib/hiring/schema.ts, which checks the answers again on submit.

export type Answer = string | string[];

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

/** The form as steps, one per section; questions before the first heading are "About you". */
export function stepsOf(questions: Question[], answers: Record<string, unknown>, skip: Set<string>, firstTitle = "About you"): { title: string; questions: Question[] }[] {
  const steps: { title: string; questions: Question[] }[] = [];
  for (const question of activeQuestions(questions, answers)) {
    if (skip.has(question.id)) continue;
    if (question.type === "section") steps.push({ title: question.label, questions: [] });
    else {
      if (steps.length === 0) steps.push({ title: firstTitle, questions: [] });
      steps[steps.length - 1].questions.push(question);
    }
  }
  return steps.filter((step) => step.questions.length > 0);
}

/** Which position a choice means, from the words the form uses ("Full-time Job", "Internship"). */
export function positionFromText(text: string): "full_time" | "internship" | "part_time" | null {
  const value = text.toLowerCase();
  if (/intern/.test(value)) return "internship";
  if (/part/.test(value)) return "part_time";
  if (/full|job/.test(value)) return "full_time";
  return null;
}

/** A link setting, kept to short plain words, as Dossier keeps it. */
export function linkTag(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.toLowerCase().replace(/[^a-z0-9 _-]/g, "").trim().slice(0, max);
  return clean || null;
}
