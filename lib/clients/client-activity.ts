import { logActivity } from "@/lib/helpers/activity-log";
import type { ActivityEventType } from "@/types/activity";
import { recordClientEvent, type ClientEventType } from "./events";

// The client actions that already wrote to the organisation feed
// (activity_log) also write the client's own timeline through this one
// call: the feed may be muted, the timeline never is. Server only.

type LogParams = Parameters<typeof logActivity>[0];

function timelineType(eventType: ActivityEventType | string, metadata: Record<string, unknown> | undefined): ClientEventType | null {
  switch (eventType) {
    case "client_created":
      return "client.created";
    case "client_edited":
      if (metadata?.action === "crew_changed") return "crew.changed";
      if (metadata && "status" in metadata && !("fields" in metadata)) return "client.status";
      return "client.edited";
    case "client_feedback_added":
      return "feedback.added";
    case "client_section_saved":
      return "section.saved";
    case "client_vault_revealed":
      return "vault.revealed";
    case "document_created":
      return "document.created";
    case "document_sent":
      return "document.sent";
    case "document_accepted":
      return "document.accepted";
    case "invoice_created":
      return "invoice.created";
    case "invoice_sent":
      return "invoice.sent";
    case "invoice_paid":
      return "invoice.paid";
    default:
      return null;
  }
}

/** logActivity() for something that happened on a client: feed and timeline. */
export async function logClientActivity(params: LogParams): Promise<void> {
  const writes: Promise<unknown>[] = [logActivity(params)];
  const type = params.entityType === "client" && params.entityId ? timelineType(params.eventType, params.metadata) : null;
  if (type && params.entityId && !params.metadata?.deleted) {
    const meta = params.metadata ?? {};
    const entity =
      typeof meta.invoiceId === "string" ? { type: "invoice", id: meta.invoiceId } : typeof meta.documentId === "string" ? { type: "document", id: meta.documentId } : null;
    writes.push(
      recordClientEvent({
        orgId: params.orgId,
        clientId: params.entityId,
        type,
        actor: params.actorId ? { id: params.actorId, name: params.actorName ?? null } : null,
        entity,
        data: meta,
        // Archiving or reactivating a client is a milestone; pausing is not.
        importance: type === "client.status" && meta.status === "paused" ? "normal" : undefined,
      }),
    );
  }
  await Promise.all(writes);
}
