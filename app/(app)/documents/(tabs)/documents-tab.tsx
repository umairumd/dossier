import { Suspense } from "react";
import { DocumentList, DOCUMENT_COLUMNS } from "@/components/documents/document-list";
import { NewDocumentDialog } from "@/components/documents/new-document-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DataListSkeleton } from "@/components/shared/skeletons";
import { TabPage, TabPageSkeleton } from "@/components/shared/tab-page";
import type { DocumentStatus } from "@/lib/clients/types";
import { listClients } from "@/lib/supabase/queries/clients/clients";
import { listDocuments } from "@/lib/supabase/queries/clients/documents";

export type DocumentView = "active" | "accepted" | "archived";

const STATUSES: Record<DocumentView, DocumentStatus[]> = {
  active: ["draft", "sent", "declined"],
  accepted: ["accepted"],
  archived: ["archived"],
};
const EMPTY: Record<DocumentView, [string, string]> = {
  active: ["Nothing in progress.", "Proposals and agreements you're writing or have sent show here."],
  accepted: ["Nothing accepted yet.", "A document marked accepted moves here."],
  archived: ["Nothing archived.", "Old versions and dropped proposals live here."],
};

export function DocumentsTab({ view }: { view: DocumentView }) {
  return (
    <Suspense fallback={<DocumentsTabSkeleton />}>
      <DocumentsTabBody view={view} />
    </Suspense>
  );
}

async function DocumentsTabBody({ view }: { view: DocumentView }) {
  const [all, clients] = await Promise.all([listDocuments(), listClients()]);
  const documents = all.filter((d) => STATUSES[view].includes(d.status));
  const action = <NewDocumentDialog clients={clients.filter((c) => c.status !== "archived").map((c) => ({ id: c.id, name: c.name }))} />;
  return (
    <TabPage description={documents.length === 0 ? EMPTY[view][0] : `${documents.length} ${documents.length === 1 ? "document" : "documents"}`} action={action} phoneAction={false}>
      <DocumentList documents={documents} emptyTitle={EMPTY[view][0]} emptyDescription={EMPTY[view][1]} phoneAction={action} />
    </TabPage>
  );
}

export function DocumentsTabSkeleton() {
  return (
    <TabPageSkeleton label="documents" action="button" actionClassName="w-[140px]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-full rounded-lg" />
        <DataListSkeleton columns={DOCUMENT_COLUMNS} header={["Document", "Client", "Kind", "Updated", ""]} rows={5} cells={["text", "badge", "text", "chevron"]} />
      </div>
    </TabPageSkeleton>
  );
}
