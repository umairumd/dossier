import type { SavedReview } from "@/lib/ai/applicant-review";
import type { OpeningStatus, PositionType, Question, Stage, WorkType } from "./schema";

// What the hiring pages receive from the server. Plain data only, so it
// can be passed to client components.

export interface OpeningSummary {
  id: string;
  title: string;
  slug: string;
  workType: WorkType;
  positionTypes: PositionType[];
  status: OpeningStatus;
  closesOn: string | null;
  /** The live form's version number; null until the form is published. */
  version: number | null;
  total: number;
  newThisWeek: number;
  counts: Record<Stage, number>;
}

export interface OpeningDetail extends OpeningSummary {
  description: string | null;
  aiGuide: string | null;
  /** The brief the AI review judges this role's applicants against. */
  aiBrief: import("@/lib/ai/role-brief").RoleBrief | null;
  aiBriefUpdatedAt: string | null;
  aiDocIds: string[];
  /** The role's own questions, as being edited. */
  draftQuestions: Question[];
  liveQuestions: Question[] | null;
  /** Shared sets this role's form includes. */
  sharedSets: string[];
  /** The draft differs from what applicants see. */
  unpublished: boolean;
  /** The latest imported sheet: to offer its questions, or to undo it. */
  lastImport: { versionId: string; sourceName: string | null; applicants: number; questions: number; createdAt: string } | null;
}

export interface ApplicationRow {
  id: string;
  openingId: string;
  openingTitle: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  channel: string | null;
  expectedSalary: number | null;
  expectedSalaryMax: number | null;
  /** The salary as the applicant wrote it, for amounts that aren't clear PKR. */
  salaryText: string | null;
  startWhen: string | null;
  positionType: PositionType | null;
  appliedRole: string | null;
  stage: Stage;
  rating: number | null;
  archived: boolean;
  starred: boolean;
  /** Some admin has opened them. */
  opened: boolean;
  /** From the link they applied by (?campaign=). */
  campaign: string | null;
  mustFailures: number;
  aiScore: number | null;
  source: "form" | "import" | "n8n" | "manual";
  submittedAt: string;
  /** Answers to the opening's glance questions, as text, by question id. */
  glance: Record<string, string>;
  /** Other applications with the same email or phone. */
  repeats: number;
  /** Those applications, newest first. */
  others: { id: string; openingTitle: string; submittedAt: string; stage: Stage }[];
}

export interface ApplicationsList {
  rows: ApplicationRow[];
  /** Glance questions, in form order, for the table's columns. */
  glanceQuestions: { id: string; label: string }[];
  /** The opening's form has must-have questions. */
  hasMustHaves: boolean;
  /** More (older) applications than this page holds. */
  hasMore: boolean;
  /** The read failed (not the same as no applicants). */
  failed: boolean;
}

export interface ActivityEntry {
  id: string;
  kind: "applied" | "imported" | "stage" | "rating" | "note";
  actorName: string | null;
  fromStage: string | null;
  toStage: string | null;
  body: string | null;
  createdAt: string;
}

export interface ApplicationFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  /** The form question it answers, for files sent with the application. */
  questionLabel: string | null;
  /** Who added it, for files added later (a test task, a portfolio). */
  addedBy: string | null;
  createdAt: string;
}

export interface ApplicationDetail {
  id: string;
  openingId: string;
  openingTitle: string;
  workType: WorkType;
  fullName: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  channel: string | null;
  expectedSalary: number | null;
  expectedSalaryMax: number | null;
  startWhen: string | null;
  portfolioUrl: string | null;
  positionType: PositionType | null;
  appliedRole: string | null;
  stage: Stage;
  rating: number | null;
  archived: boolean;
  starred: boolean;
  campaign: string | null;
  /** The shared notepad admins keep about this applicant. */
  notes: { text: string; updatedAt: string | null; updatedBy: string | null };
  source: ApplicationRow["source"];
  submittedAt: string;
  answers: Record<string, unknown>;
  /** The questions as this applicant saw them. */
  questions: Question[];
  versionLabel: string | null;
  /** Answers came from an imported sheet: only what was answered is shown. */
  fromImport: boolean;
  mustFailures: string[];
  ai: SavedReview | null;
  /** When the role's brief last changed: a review scored before it is out of date. */
  briefUpdatedAt: string | null;
  /** The CV as text (lib/hiring/cv-reader.ts); status null when not read yet. */
  cv: { found: boolean; status: "ok" | "empty" | "failed" | "unreadable" | null; text: string | null; error: string | null; readAt: string | null };
  files: ApplicationFile[];
  activity: ActivityEntry[];
  others: { id: string; openingTitle: string; stage: Stage; submittedAt: string }[];
  /** Neighbours in the same opening, newest first, for previous and next. */
  previousId: string | null;
  nextId: string | null;
}
