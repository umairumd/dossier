import { Badge } from "@/components/ui/badge";
import type { DocumentKind, DocumentStatus } from "@/lib/clients/types";

export const DOCUMENT_STATUS: Record<DocumentStatus, { label: string; variant: "neutral" | "info" | "success" | "danger" | "warning" }> = {
  draft: { label: "Draft", variant: "neutral" },
  sent: { label: "Sent", variant: "info" },
  accepted: { label: "Accepted", variant: "success" },
  declined: { label: "Declined", variant: "danger" },
  archived: { label: "Archived", variant: "neutral" },
};

export const KIND_LABEL: Record<DocumentKind, string> = { proposal: "Proposal", agreement: "Agreement" };

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const meta = DOCUMENT_STATUS[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function DocumentKindBadge({ kind }: { kind: DocumentKind }) {
  return <Badge variant="outline">{KIND_LABEL[kind]}</Badge>;
}
