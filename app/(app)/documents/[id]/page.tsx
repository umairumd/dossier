import { notFound } from "next/navigation";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { DocumentActions } from "@/components/documents/document-actions";
import { DocumentKindBadge, DocumentStatusBadge } from "@/components/documents/document-badge";
import { DocumentEditor } from "@/components/documents/document-editor";
import { DocumentBlocks } from "@/components/documents/document-view";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { isAiConfigured } from "@/lib/ai/cloudflare";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { getClient } from "@/lib/supabase/queries/clients/clients";
import { getDocument } from "@/lib/supabase/queries/clients/documents";

export const metadata = { title: "Document" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const document = await getDocument(id);
  if (!document) notFound();
  const client = await getClient(document.clientId);

  return (
    <div className="flex flex-col gap-6">
      <BreadcrumbLabel label={document.title} />
      <PageHeader
        title={
          <>
            <span className="truncate">{document.title}</span>
            <DocumentKindBadge kind={document.kind} />
            <DocumentStatusBadge status={document.status} />
          </>
        }
        description={`${document.clientName} · version ${document.version}${document.createdByName ? ` · ${document.createdByName}` : ""}`}
        action={<DocumentActions document={document} clientEmail={client?.email ?? null} publicUrl={`${getSiteUrl()}/d/${document.publicToken}`} />}
      />
      {document.status === "draft" ? (
        <DocumentEditor document={document} currency={client?.currency ?? "PKR"} aiAvailable={isAiConfigured()} />
      ) : (
        <Card>
          <CardContent className="py-6">
            <DocumentBlocks blocks={document.blocks} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
