import { createAdminClient } from "@/lib/supabase/admin";

// The client's timeline. Server only (not a "use server" file).
//
// Every change on a client goes through recordClientEvent(). Unlike the
// organisation feed (activity_log), this is the client's own record: it is
// always written, also for an owner who muted the feed, because the crew
// relies on it to know what happened.

export type ClientEventKind = "note" | "work" | "money" | "docs" | "brand" | "crew" | "client" | "system";
export type ClientEventImportance = "milestone" | "normal" | "system";

/** Every event type, with its kind and how much it matters. */
export const CLIENT_EVENT_TYPES = {
  "client.created": { kind: "client", importance: "milestone" },
  "client.edited": { kind: "client", importance: "normal" },
  "client.status": { kind: "client", importance: "milestone" },
  "note.posted": { kind: "note", importance: "normal" },
  "crew.changed": { kind: "crew", importance: "normal" },
  "briefing.read": { kind: "crew", importance: "system" },
  "section.saved": { kind: "brand", importance: "normal" },
  "brand.saved": { kind: "brand", importance: "normal" },
  "brand.restored": { kind: "brand", importance: "normal" },
  "rule.added": { kind: "brand", importance: "normal" },
  "rule.edited": { kind: "brand", importance: "normal" },
  "rule.removed": { kind: "brand", importance: "normal" },
  "contact.added": { kind: "client", importance: "normal" },
  "contact.edited": { kind: "client", importance: "normal" },
  "contact.removed": { kind: "client", importance: "normal" },
  "channel.added": { kind: "client", importance: "normal" },
  "channel.edited": { kind: "client", importance: "normal" },
  "channel.removed": { kind: "client", importance: "normal" },
  "files.added": { kind: "work", importance: "normal" },
  "files.removed": { kind: "work", importance: "normal" },
  "service.added": { kind: "work", importance: "normal" },
  "service.edited": { kind: "work", importance: "normal" },
  "service.removed": { kind: "work", importance: "normal" },
  "plan.saved": { kind: "work", importance: "normal" },
  "plan.removed": { kind: "work", importance: "normal" },
  "deliverables.created": { kind: "work", importance: "normal" },
  "deliverable.stage": { kind: "work", importance: "normal" },
  "deliverable.approved": { kind: "work", importance: "milestone" },
  "deliverable.delivered": { kind: "work", importance: "normal" },
  "feedback.added": { kind: "client", importance: "normal" },
  "document.created": { kind: "docs", importance: "normal" },
  "document.sent": { kind: "docs", importance: "normal" },
  "document.accepted": { kind: "docs", importance: "milestone" },
  "document.declined": { kind: "docs", importance: "normal" },
  "invoice.created": { kind: "money", importance: "normal" },
  "invoice.sent": { kind: "money", importance: "normal" },
  "invoice.paid": { kind: "money", importance: "milestone" },
  "invoice.void": { kind: "money", importance: "normal" },
  "vault.revealed": { kind: "system", importance: "system" },
  "vault.changed": { kind: "system", importance: "system" },
} as const satisfies Record<string, { kind: ClientEventKind; importance: ClientEventImportance }>;

export type ClientEventType = keyof typeof CLIENT_EVENT_TYPES;

/** Vault events are only shown to people who may open the vault. */
const SENSITIVE: ReadonlySet<ClientEventType> = new Set(["vault.revealed", "vault.changed"]);

export interface RecordClientEvent {
  orgId: string;
  clientId: string;
  type: ClientEventType;
  actor?: { id: string; name: string | null } | null;
  entity?: { type: string; id: string } | null;
  /** Details for the row: a diff, a title, a number. Never a secret. */
  data?: Record<string, unknown>;
  /** Overrides the type's usual importance (a status change to Archived is a milestone too). */
  importance?: ClientEventImportance;
}

/**
 * Adds one row to the client's timeline. Never throws: a failed timeline
 * write must not undo the change itself; it is logged instead.
 */
export async function recordClientEvent(event: RecordClientEvent): Promise<void> {
  const definition = CLIENT_EVENT_TYPES[event.type];
  try {
    const { error } = await createAdminClient()
      .from("client_events")
      .insert({
        organization_id: event.orgId,
        client_id: event.clientId,
        type: event.type,
        kind: definition.kind,
        importance: event.importance ?? definition.importance,
        actor_id: event.actor?.id ?? null,
        actor_name: event.actor?.name ?? null,
        entity_type: event.entity?.type ?? null,
        entity_id: event.entity?.id ?? null,
        data: event.data ?? {},
        sensitive: SENSITIVE.has(event.type),
      });
    if (error) console.error(`[client-events] Could not record ${event.type}:`, error.message);
    // The client list sorts and shows "last activity" from this column.
    else if ((event.importance ?? definition.importance) !== "system") {
      await createAdminClient().from("clients").update({ last_activity_at: new Date().toISOString() }).eq("id", event.clientId);
    }
  } catch (error) {
    console.error(`[client-events] Could not record ${event.type}:`, error);
  }
}

/** A field-by-field difference for the timeline: what was, what is. */
export type FieldChange = { field: string; before: string | null; after: string | null };

/** Compares two flat records and names what changed, for the timeline. */
export function diffFields(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown>,
  labels: Record<string, string>,
): FieldChange[] {
  const show = (value: unknown): string | null => {
    if (value === null || value === undefined || value === "") return null;
    if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : null;
    if (typeof value === "boolean") return value ? "Yes" : "No";
    const text = String(value);
    return text.length > 160 ? `${text.slice(0, 157)}…` : text;
  };
  const changes: FieldChange[] = [];
  for (const [key, label] of Object.entries(labels)) {
    const a = show(before?.[key]);
    const b = show(after[key]);
    if (a !== b) changes.push({ field: label, before: a, after: b });
  }
  return changes;
}
