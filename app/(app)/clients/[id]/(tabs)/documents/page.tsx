import { notFound } from "next/navigation";
import { DocumentList } from "@/components/documents/document-list";
import { NewDocumentDialog } from "@/components/documents/new-document-dialog";
import { TabPage } from "@/components/shared/tab-page";
import { clientContext } from "@/lib/clients/access";
import { listDocuments } from "@/lib/supabase/queries/clients/documents";

export const metadata = { title: "Client · Proposals" };

export default async function ClientDocumentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await clientContext();
  if (!ctx || !ctx.documents) notFound();
  const documents = await listDocuments(id);
  const action = <NewDocumentDialog clients={[]} clientId={id} />;
  return (
    <TabPage description={documents.length === 0 ? "No proposals or agreements yet" : `${documents.length} ${documents.length === 1 ? "document" : "documents"}`} action={action} phoneAction={false}>
      <DocumentList documents={documents} showClient={false} emptyTitle="No documents for this client." emptyDescription="Start a proposal or agreement; it can be drafted from the intake in one click." phoneAction={action} />
    </TabPage>
  );
}
