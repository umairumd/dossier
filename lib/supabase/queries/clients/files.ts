import { cache } from "react";
import { clientContext, gateClient } from "@/lib/clients/access";
import { isStorageConfigured } from "@/lib/storage/r2";

export interface ClientFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  addedBy: string | null;
  addedById: string | null;
  createdAt: string;
}

export interface ClientFiles {
  /** False until storage is connected. */
  available: boolean;
  files: ClientFile[];
}

/** Briefs, brand assets and signed papers kept on a client. Whoever sees the client sees them. */
export const getClientFiles = cache(async (clientId: string): Promise<ClientFiles> => {
  const unavailable: ClientFiles = { available: false, files: [] };
  const ctx = await clientContext();
  if (!ctx || !isStorageConfigured()) return unavailable;
  const gate = await gateClient(ctx, clientId);
  if (!gate) return unavailable;
  const { data, error } = await ctx.admin
    .from("files")
    .select("id, name, content_type, size_bytes, uploaded_by, created_at")
    .eq("organization_id", ctx.orgId)
    .eq("owner_type", "client")
    .eq("owner_id", clientId)
    .eq("status", "attached")
    .order("created_at", { ascending: false });
  if (error) return unavailable;
  const uploaderIds = [...new Set((data ?? []).map((row) => row.uploaded_by as string | null).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const { data: people } = await ctx.admin.from("profiles").select("id, full_name").in("id", uploaderIds);
    for (const person of people ?? []) if (person.full_name) names.set(person.id as string, person.full_name as string);
  }
  return {
    available: true,
    files: (data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      contentType: row.content_type as string,
      sizeBytes: Number(row.size_bytes),
      addedBy: row.uploaded_by ? (names.get(row.uploaded_by as string) ?? null) : null,
      addedById: (row.uploaded_by as string | null) ?? null,
      createdAt: row.created_at as string,
    })),
  };
});
