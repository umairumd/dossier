"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addStaffDocuments,
  removeStaffDocument,
} from "@/lib/actions/admin/staff-documents";
import {
  FileViewer,
  type FileViewerState,
  prefetchFileLinks,
  warmViewerFor,
} from "@/components/shared/file-viewer";
import {
  UploadProgressList,
  useUploads,
} from "@/components/shared/upload-progress";
import {
  ALLOWED_TYPES,
  MAX_FILE_BYTES,
  MAX_STAFF_DOCUMENTS,
  STAFF_DOCUMENT_LABELS,
  formatBytes,
  isImageType,
} from "@/lib/storage/rules";
import type { StaffDocument } from "@/lib/supabase/queries/admin/staff-documents";

// Contracts, IDs and other documents kept on a person's profile. Shown only
// to owners and admins; the person and their manager never see this card.

const ACCEPT = Object.values(ALLOWED_TYPES)
  .flatMap((type) => type.extensions.map((extension) => `.${extension}`))
  .join(",");

export function StaffDocumentsCard({
  profileId,
  firstName,
  documents,
}: {
  profileId: string;
  firstName: string;
  documents: StaffDocument[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState<string>(STAFF_DOCUMENT_LABELS[0]);
  const uploads = useUploads();
  const uploading = uploads.busy;
  const [viewing, setViewing] = useState<FileViewerState | null>(null);
  const [removing, setRemoving] = useState<StaffDocument | null>(null);
  const [pending, startTransition] = useTransition();
  const room = MAX_STAFF_DOCUMENTS - documents.length;

  const add = async (picked: File[]) => {
    if (picked.length === 0) return;
    if (picked.length > room) {
      toast.error(
        `A profile can hold ${MAX_STAFF_DOCUMENTS} documents. Remove one to add another.`,
      );
      return;
    }
    // Stored as given: a scan that has been shrunk may not be readable.
    const outcomes = await uploads.run("staff_document", profileId, picked, {
      keepOriginal: true,
    });
    const done: string[] = [];
    for (const outcome of outcomes) {
      if (outcome.ok) done.push(outcome.stored.id);
      else toast.error(`${outcome.file.name}: ${outcome.error}`);
    }
    if (done.length > 0) {
      const saved = await addStaffDocuments(profileId, done, label);
      if (saved.ok)
        toast.success(
          done.length === 1
            ? "Document added"
            : `${done.length} documents added`,
        );
      else toast.error(saved.error);
    }
    router.refresh();
  };

  const open = (document: StaffDocument) =>
    setViewing({ files: documents, index: documents.indexOf(document) });

  const ids = documents.map((document) => document.id).join(",");
  useEffect(() => {
    if (!ids) return;
    prefetchFileLinks(ids.split(","));
    warmViewerFor(documents);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const remove = () =>
    startTransition(async () => {
      if (!removing) return;
      const result = await removeStaffDocument(profileId, removing.id);
      setRemoving(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Document removed");
      router.refresh();
    });

  return (
    <Card>
      <CardTitleHeader
        title="Staff documents"
        aside={
          <span className="flex items-center gap-1.5">
            <Lock className="size-3.5" aria-hidden />
            Owners and admins only
          </span>
        }
      />
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="sm:w-44">
            <Select value={label} onValueChange={setLabel}>
              <SelectTrigger className="w-full" aria-label="Kind of document">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAFF_DOCUMENT_LABELS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="outline"
            disabled={uploading || room <= 0}
            onClick={() => input.current?.click()}
          >
            {uploading ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Upload aria-hidden />
            )}
            {uploading ? "Uploading…" : "Add document"}
          </Button>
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
        </div>

        <UploadProgressList uploads={uploads.list} />

        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No documents yet. Keep {firstName}&apos;s contract, ID and other
            papers here: PDFs, pictures or Office files, up to{" "}
            {formatBytes(MAX_FILE_BYTES)} each. {firstName} can&apos;t see them.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {documents.map((document) => {
              const Icon = isImageType(document.contentType)
                ? ImageIcon
                : FileText;
              return (
                <li
                  key={document.id}
                  className="flex items-center gap-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => open(document)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill-active text-muted-foreground">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm">{document.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {formatBytes(document.sizeBytes)} ·{" "}
                        {document.addedBy ?? "Former employee"} ·{" "}
                        {new Date(document.createdAt).toLocaleDateString(
                          "en-US",
                          {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          },
                        )}
                      </span>
                    </span>
                  </button>
                  <Badge variant="neutral" className="shrink-0">
                    {document.label}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 text-muted-foreground"
                    onClick={() => setRemoving(document)}
                    aria-label={`Remove ${document.name}`}
                    title="Remove"
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <FileViewer state={viewing} onChange={setViewing} />

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? null : setRemoving(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove &quot;{removing?.name}&quot;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The document is deleted for good. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                remove();
              }}
            >
              {pending ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
