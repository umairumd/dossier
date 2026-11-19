import { createAdminClient } from "@/lib/supabase/admin";
import { attachFiles, removeFiles } from "@/lib/storage/files";
import { isFieldPurpose, type FieldSnapshotEntry, type FieldType, type ReportFileAnswer } from "@/types/template";

// After a report is submitted or saved: ties its "files" answers to it,
// deletes files that were taken off, and records the questions as they are
// now (field_snapshot). Server only. Never throws: a report is never lost
// because of its files.

type AdminClient = ReturnType<typeof createAdminClient>;

/** True when the answers include a files question (even an emptied one). */
export function hasFileAnswers(responses: Record<string, unknown>): boolean {
  return Object.values(responses ?? {}).some((value) => Array.isArray(value));
}

export async function finishReportSave(input: {
  reportId: string;
  authorId: string;
  organizationId: string;
  templateId: string | null;
  responses: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = createAdminClient();
    const fields = input.templateId ? await templateFields(admin, input.templateId) : [];
    const snapshot: Record<string, FieldSnapshotEntry> = {};
    for (const field of fields) {
      snapshot[field.key] = {
        label: field.label,
        type: field.field_type,
        unit: field.unit,
        purpose: isFieldPurpose(field.purpose) ? field.purpose : null,
      };
    }

    const fileKeys = fields.filter((field) => field.field_type === "files").map((field) => field.key);
    const responses = { ...input.responses };
    if (fileKeys.length > 0) {
      const wanted = new Set(
        fileKeys.flatMap((key) => (Array.isArray(responses[key]) ? responses[key] : []))
          .map((item) => (item && typeof item === "object" ? (item as { id?: unknown }).id : null))
          .filter((id): id is string => typeof id === "string"),
      );

      // Only the author's own uploads are taken.
      await attachFiles(admin, {
        fileIds: [...wanted],
        ownerType: "report",
        ownerId: input.reportId,
        uploadedBy: input.authorId,
        organizationId: input.organizationId,
      });

      const { data: attached } = await admin
        .from("files")
        .select("id, name, content_type, size_bytes")
        .eq("owner_type", "report")
        .eq("owner_id", input.reportId)
        .eq("status", "attached");
      const kept = new Map(
        (attached ?? []).map((row) => [
          row.id as string,
          {
            id: row.id as string,
            name: row.name as string,
            contentType: row.content_type as string,
            sizeBytes: Number(row.size_bytes),
          } satisfies ReportFileAnswer,
        ]),
      );

      // Taken off the report while editing: deleted for good.
      const dropped = [...kept.keys()].filter((id) => !wanted.has(id));
      if (dropped.length > 0) await removeFiles(admin, dropped);

      // The answers keep only files that really belong to this report.
      for (const key of fileKeys) {
        const list = Array.isArray(responses[key]) ? (responses[key] as { id?: unknown }[]) : [];
        responses[key] = list
          .map((item) => (typeof item?.id === "string" ? kept.get(item.id) : undefined))
          .filter((item): item is ReportFileAnswer => Boolean(item) && !dropped.includes(item!.id));
      }
    }

    await admin
      .from("daily_reports")
      .update({
        field_responses: responses,
        ...(fields.length > 0 ? { field_snapshot: snapshot } : {}),
      })
      .eq("id", input.reportId);
  } catch (error) {
    console.error("[reports] Could not finish saving the report's files:", error);
  }
}

async function templateFields(admin: AdminClient, templateId: string) {
  const { data } = await admin
    .from("template_fields")
    .select("key, label, field_type, unit, purpose")
    .eq("template_id", templateId);
  return (data ?? []) as { key: string; label: string; field_type: FieldType; unit: string | null; purpose: string | null }[];
}
