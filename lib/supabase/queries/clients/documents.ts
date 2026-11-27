import { cache } from "react";
import { clientContext, gateClient, managedClientIds } from "@/lib/clients/access";
import type { ClientDocument, DocumentBlock, DocumentKind, DocumentStatus } from "@/lib/clients/types";

const COLUMNS =
  "id, client_id, kind, title, status, blocks, version, from_document_id, public_token, sent_at, accepted_at, created_by, created_at, updated_at, client:clients!client_documents_client_id_fkey(name), creator:profiles!client_documents_created_by_fkey(full_name)";

type Row = {
  id: string;
  client_id: string;
  kind: DocumentKind;
  title: string;
  status: DocumentStatus;
  blocks: unknown;
  version: number;
  from_document_id: string | null;
  public_token: string;
  sent_at: string | null;
  accepted_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  client: { name: string } | { name: string }[] | null;
  creator: { full_name: string } | { full_name: string }[] | null;
};

const one = <T,>(value: T | T[] | null): T | null => (Array.isArray(value) ? (value[0] ?? null) : value);

/** Only well-formed blocks survive; anything else is dropped rather than crashing the editor. */
export function readBlocks(raw: unknown): DocumentBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: DocumentBlock[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    if (!item || typeof item !== "object" || typeof item.id !== "string") continue;
    const id = item.id;
    switch (item.type) {
      case "heading":
      case "paragraph":
        out.push({ id, type: item.type, text: typeof item.text === "string" ? item.text : "" });
        break;
      case "list":
        out.push({ id, type: "list", items: Array.isArray(item.items) ? item.items.map((i) => String(i)) : [] });
        break;
      case "pricing":
        out.push({
          id,
          type: "pricing",
          currency: typeof item.currency === "string" ? item.currency : "PKR",
          note: typeof item.note === "string" ? item.note : undefined,
          rows: Array.isArray(item.rows)
            ? (item.rows as Record<string, unknown>[]).map((row) => ({ label: String(row?.label ?? ""), amount: Number(row?.amount ?? 0) || 0 }))
            : [],
        });
        break;
      default:
        break;
    }
  }
  return out;
}

function toDocument(row: Row): ClientDocument {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: one(row.client)?.name ?? "",
    kind: row.kind,
    title: row.title,
    status: row.status,
    blocks: readBlocks(row.blocks),
    version: row.version,
    fromDocumentId: row.from_document_id,
    publicToken: row.public_token,
    sentAt: row.sent_at,
    acceptedAt: row.accepted_at,
    createdBy: row.created_by,
    createdByName: one(row.creator)?.full_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const listDocuments = cache(async (clientId?: string): Promise<ClientDocument[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  if (clientId && !(await gateClient(ctx, clientId))) return [];
  let query = ctx.admin.from("client_documents").select(COLUMNS).eq("organization_id", ctx.orgId).order("updated_at", { ascending: false }).limit(500);
  if (clientId) query = query.eq("client_id", clientId);
  else if (ctx.access === "assigned") {
    const ids = await managedClientIds(ctx);
    if (ids.length === 0) return [];
    query = query.in("client_id", ids);
  }
  const { data, error } = await query;
  if (error) throw new Error("Failed to load documents.");
  return ((data ?? []) as unknown as Row[]).map(toDocument);
});

export const getDocument = cache(async (documentId: string): Promise<ClientDocument | null> => {
  const ctx = await clientContext();
  if (!ctx || !/^[0-9a-f-]{36}$/i.test(documentId)) return null;
  const { data } = await ctx.admin.from("client_documents").select(COLUMNS).eq("id", documentId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!data) return null;
  const row = data as unknown as Row;
  if (!(await gateClient(ctx, row.client_id))) return null;
  return toDocument(row);
});
