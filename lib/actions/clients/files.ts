"use server";

import { revalidatePath } from "next/cache";
import { clientContext, gateClient } from "@/lib/clients/access";
import { attachFiles, getFile, removeFiles } from "@/lib/storage/files";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Result = { ok: true } | { ok: false; error: string };

/** Files that just finished uploading become the client's files. */
export async function addClientFiles(clientId: string, fileIds: string[]): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const ids = (Array.isArray(fileIds) ? fileIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 20);
  if (ids.length === 0) return { ok: false, error: "No files to add." };
  await attachFiles(ctx.admin, { fileIds: ids, ownerType: "client", ownerId: clientId, uploadedBy: ctx.me.id, organizationId: ctx.orgId });
  revalidatePath(`/clients/${clientId}/files`);
  return { ok: true };
}

/** Leaders remove any file; others only the ones they added. */
export async function removeClientFile(clientId: string, fileId: string): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  if (!UUID.test(fileId)) return { ok: false, error: "File not found." };
  const file = await getFile(ctx.admin, fileId);
  if (!file || file.organizationId !== ctx.orgId || file.ownerType !== "client" || file.ownerId !== clientId) return { ok: false, error: "File not found." };
  if (!ctx.leader && file.uploadedBy !== ctx.me.id) return { ok: false, error: "You can only remove files you added." };
  await removeFiles(ctx.admin, [fileId]);
  revalidatePath(`/clients/${clientId}/files`);
  return { ok: true };
}
