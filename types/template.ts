export interface ReportTemplate {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  createdBy: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  fieldCount?: number;
}

export interface TemplateField {
  id: string;
  templateId: string;
  key: string;
  label: string;
  placeholder: string | null;
  fieldType:
    | "textarea"
    | "text"
    | "number"
    | "select"
    | "checkbox"
    | "url"
    | "files";
  isRequired: boolean;
  isPreview: boolean;
  fieldOrder: number;
  options: string[] | null;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  /** What the question is for; used by AI summaries. Null: worked out from the question. */
  purpose: FieldPurpose | null;
  createdAt: string;
}

/**
 * Question purposes are kept and saved, but not shown while AI summaries
 * (their only use) are being built on their own branch.
 */
export const SHOW_FIELD_PURPOSES = false;

export type FieldPurpose = "done" | "plan" | "blocker" | "metric" | "note" | "private";

export const FIELD_PURPOSES: { value: FieldPurpose; label: string; hint: string }[] = [
  { value: "done", label: "Work done", hint: "What was finished or delivered" },
  { value: "plan", label: "Plans", hint: "What comes next" },
  { value: "blocker", label: "Blocker", hint: "What is in the way" },
  { value: "metric", label: "Metric", hint: "A number to add up over the week" },
  { value: "note", label: "Note", hint: "Anything else worth knowing" },
  { value: "private", label: "Keep out of summaries", hint: "Never sent to AI summaries" },
];

export function isFieldPurpose(value: unknown): value is FieldPurpose {
  return FIELD_PURPOSES.some((purpose) => purpose.value === value);
}

/** What a report keeps of each question, as it was when the report was written. */
export interface FieldSnapshotEntry {
  label: string;
  type: FieldType;
  unit: string | null;
  purpose: FieldPurpose | null;
}

/** A file attached through a "files" question, as stored in the report's answers. */
export interface ReportFileAnswer {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export interface ReportTemplateWithFields extends ReportTemplate {
  fields: TemplateField[];
}

export type FieldType = TemplateField["fieldType"];

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  textarea: "Long text",
  text: "Short text",
  number: "Number",
  select: "Dropdown",
  checkbox: "Yes / No",
  url: "Link / URL",
  files: "Files",
};
