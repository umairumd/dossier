"use client";

import { useRef } from "react";
import { Loader2, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { FileChips } from "@/components/shared/file-chips";
import { UploadProgressList, useUploads } from "@/components/shared/upload-progress";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MAX_REPORT_FILES } from "@/lib/reports/constants";
import { ALLOWED_TYPES, MAX_FILE_BYTES, formatBytes } from "@/lib/storage/rules";
import type { ReportFileAnswer, TemplateField } from "@/types/template";

// A "files" question in the report form. Files upload as soon as they are
// picked; the report keeps them when it is submitted or saved. Removing one
// here takes it off the answer, and saving the report deletes it.

const ACCEPT = Object.values(ALLOWED_TYPES)
  .flatMap((type) => type.extensions.map((extension) => `.${extension}`))
  .join(",");

export function reportFiles(value: unknown): ReportFileAnswer[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is ReportFileAnswer =>
      Boolean(item) && typeof item === "object" && typeof (item as ReportFileAnswer).id === "string",
  );
}

export function ReportFilesInput({
  field,
  value,
  onChange,
  error,
}: {
  field: TemplateField;
  value: unknown;
  onChange?: (value: unknown) => void;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const uploads = useUploads();
  const uploading = uploads.busy;
  const files = reportFiles(value);
  const room = MAX_REPORT_FILES - files.length;

  const add = async (picked: File[]) => {
    if (picked.length === 0) return;
    if (picked.length > room) {
      toast.error(`A report can carry ${MAX_REPORT_FILES} files.`);
      return;
    }
    const outcomes = await uploads.run("report", null, picked);
    let next = files;
    for (const outcome of outcomes) {
      if (!outcome.ok) {
        toast.error(`${outcome.file.name}: ${outcome.error}`);
        continue;
      }
      const { id, name, contentType, sizeBytes } = outcome.stored;
      next = [...next, { id, name, contentType, sizeBytes }];
    }
    if (next !== files) onChange?.(next);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label>
        {field.label}
        {field.isRequired ? <span className="ml-0.5 text-muted-foreground">*</span> : null}
      </Label>
      <div className="flex flex-col gap-2">
        <FileChips
          files={files}
          onRemove={(file) => onChange?.(files.filter((item) => item.id !== file.id))}
        />
        <UploadProgressList uploads={uploads.list} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading || room <= 0}
            onClick={() => input.current?.click()}
          >
            {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Paperclip aria-hidden />}
            {uploading ? "Uploading…" : "Attach files"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Up to {MAX_REPORT_FILES} files, {formatBytes(MAX_FILE_BYTES)} each
          </span>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])];
          event.target.value = "";
          void add(picked);
        }}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
