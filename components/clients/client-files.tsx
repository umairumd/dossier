"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Image as ImageIcon, Loader2, Paperclip, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { FileViewer, type FileViewerState, prefetchFileLinks, warmViewerFor } from "@/components/shared/file-viewer";
import { UploadProgressList, useUploads } from "@/components/shared/upload-progress";
import { addClientFiles, removeClientFile } from "@/lib/actions/clients/files";
import { MAX_CLIENT_FILES } from "@/lib/clients/types";
import { ALLOWED_TYPES, MAX_FILE_BYTES, formatBytes, isImageType } from "@/lib/storage/rules";
import type { ClientFile } from "@/lib/supabase/queries/clients/files";

const ACCEPT = Object.values(ALLOWED_TYPES).flatMap((type) => type.extensions.map((extension) => `.${extension}`)).join(",");

/** The upload button of the Files tab; lives in the tab's intro row. */
export function ClientFilesUpload({ clientId, count }: { clientId: string; count: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const uploads = useUploads();
  const room = MAX_CLIENT_FILES - count;

  const add = async (picked: File[]) => {
    if (picked.length === 0) return;
    if (picked.length > room) {
      toast.error(`A client can hold ${MAX_CLIENT_FILES} files. Remove one to add another.`);
      return;
    }
    const outcomes = await uploads.run("client", clientId, picked, { keepOriginal: true });
    const done: string[] = [];
    for (const outcome of outcomes) {
      if (outcome.ok) done.push(outcome.stored.id);
      else toast.error(`${outcome.file.name}: ${outcome.error}`);
    }
    if (done.length > 0) {
      const saved = await addClientFiles(clientId, done);
      if (saved.ok) toast.success(done.length === 1 ? "File added" : `${done.length} files added`);
      else toast.error(saved.error);
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" disabled={uploads.busy || room <= 0} onClick={() => input.current?.click()}>
        {uploads.busy ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
        {uploads.busy ? "Uploading…" : "Add files"}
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
      <UploadProgressList uploads={uploads.list} />
    </div>
  );
}

export function ClientFileList({ clientId, files, meId, leader }: { clientId: string; files: ClientFile[]; meId: string; leader: boolean }) {
  const router = useRouter();
  const [viewing, setViewing] = useState<FileViewerState | null>(null);
  const [removing, setRemoving] = useState<ClientFile | null>(null);
  const [pending, startTransition] = useTransition();

  const ids = files.map((file) => file.id).join(",");
  useEffect(() => {
    if (!ids) return;
    prefetchFileLinks(ids.split(","));
    warmViewerFor(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const remove = () =>
    startTransition(async () => {
      if (!removing) return;
      const result = await removeClientFile(clientId, removing.id);
      setRemoving(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("File removed");
      router.refresh();
    });

  if (files.length === 0) {
    return (
      <EmptyState
        icon={<Paperclip className="size-5" />}
        title="No files yet."
        description={`Briefs, brand assets, logos and signed papers: PDFs, pictures or Office files, up to ${formatBytes(MAX_FILE_BYTES)} each.`}
      />
    );
  }

  return (
    <div className="surface-card rounded-xl bg-card px-4">
      <ul className="flex flex-col divide-y divide-line">
        {files.map((file) => {
          const Icon = isImageType(file.contentType) ? ImageIcon : FileText;
          const mayRemove = leader || file.addedById === meId;
          return (
            <li key={file.id} className="flex items-center gap-3 py-2.5">
              <button
                type="button"
                onClick={() => setViewing({ files, index: files.indexOf(file) })}
                className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill-active text-muted-foreground">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm">{file.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {formatBytes(file.sizeBytes)} · {file.addedBy ?? "Former employee"} ·{" "}
                    {new Date(file.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
                  </span>
                </span>
              </button>
              {mayRemove ? (
                <Button variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground" onClick={() => setRemoving(file)} aria-label={`Remove ${file.name}`} title="Remove">
                  <X aria-hidden />
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      <FileViewer state={viewing} onChange={setViewing} />

      <AlertDialog open={removing !== null} onOpenChange={(open) => (open ? null : setRemoving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove &quot;{removing?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>The file is deleted for good. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={(event) => { event.preventDefault(); remove(); }}>
              {pending ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
