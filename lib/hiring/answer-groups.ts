import { activeQuestions, answerText, safeHref, type Question } from "./schema";
import type { ApplicationDetail } from "./types";

// How an application's answers are laid out for reading: under their section
// headings, without the standard fields (shown at the top) and, for imports,
// without the questions the applicant never reached. Pure.

export type AnswerGroup = { title: string | null; questions: Question[] };

export function answerGroups(app: Pick<ApplicationDetail, "questions" | "answers" | "fromImport">): { groups: AnswerGroup[]; cvLink: string | null } {
  const asked = activeQuestions(app.questions, app.answers);
  const answered = (question: Question) => answerText(app.answers[question.id]).trim() !== "";
  // An imported CV is a link (Google Drive): it sits with the contact links, not among the answers.
  const cvQuestion = app.questions.find((question) => question.type === "link" && /\b(resume|cv)\b/i.test(question.label) && safeHref(answerText(app.answers[question.id])));
  const cvLink = safeHref(answerText(app.answers.cv)) ?? (cvQuestion ? safeHref(answerText(app.answers[cvQuestion.id])) : null);

  const groups: AnswerGroup[] = [{ title: null, questions: [] }];
  for (const question of asked) {
    if (question.role === "standard" || question.type === "file" || question.id === cvQuestion?.id) continue;
    if (question.type === "section") {
      groups.push({ title: question.label, questions: [] });
      continue;
    }
    if (app.fromImport && !answered(question)) continue;
    groups[groups.length - 1].questions.push(question);
  }
  const shown = groups.filter((group) => group.questions.length > 0);
  const known = new Set(app.questions.map((question) => question.id));
  const loose = Object.keys(app.answers).filter((key) => !known.has(key) && answerText(app.answers[key]).trim());
  if (loose.length) shown.push({ title: "Other answers", questions: loose.map((key) => ({ id: key, label: key, type: "short_text", required: false, role: "detail" })) });
  return { groups: shown, cvLink };
}
