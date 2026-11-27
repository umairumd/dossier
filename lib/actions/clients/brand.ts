"use server";

import { actor, bumpBriefing, gateFor, revalidateClient, UUID, type ActionResult } from "@/lib/clients/action-helpers";
import { BRAND_ASSET_KINDS, EMPTY_BRAND, MAX_BRAND_ASSETS, cleanBrand, describeBrandChange, type BrandAssetKind, type BrandKit } from "@/lib/clients/brand";
import { recordClientEvent } from "@/lib/clients/events";
import { attachFiles, removeFiles } from "@/lib/storage/files";
import type { ClientContext } from "@/lib/clients/access";

// The brand kit is one document with a version number. A save says which
// version it was made from; if someone saved in between, it is refused
// instead of silently overwriting their work. Every save keeps the
// previous version, so any of them can be restored.

async function current(ctx: ClientContext, clientId: string): Promise<{ kit: BrandKit; version: number; exists: boolean }> {
  const { data } = await ctx.admin.from("client_brand").select("data, version").eq("client_id", clientId).maybeSingle();
  return data ? { kit: cleanBrand(data.data), version: data.version as number, exists: true } : { kit: EMPTY_BRAND, version: 0, exists: false };
}

/** Writes a new version (keeping the old one) when the base version still matches. */
async function write(
  ctx: ClientContext,
  clientId: string,
  next: BrandKit,
  baseVersion: number,
): Promise<{ ok: true; version: number; before: BrandKit } | { ok: false; error: string }> {
  const existing = await current(ctx, clientId);
  if (existing.version !== baseVersion) {
    return { ok: false, error: "Someone else saved the brand kit since you opened it. Reload to see their changes, then make yours again." };
  }
  const now = new Date().toISOString();
  const version = existing.version + 1;
  if (existing.exists) {
    await ctx.admin.from("client_brand_versions").insert({ client_id: clientId, version: existing.version, data: existing.kit, saved_by: ctx.me.id });
    const { data: updated, error } = await ctx.admin
      .from("client_brand")
      .update({ data: next, version, updated_by: ctx.me.id, updated_at: now })
      .eq("client_id", clientId)
      .eq("version", existing.version)
      .select("version");
    if (error) return { ok: false, error: "Couldn't save the brand kit." };
    if (!updated?.length) return { ok: false, error: "Someone else saved the brand kit a moment ago. Reload, then make your change again." };
  } else {
    const { error } = await ctx.admin.from("client_brand").insert({ client_id: clientId, organization_id: ctx.orgId, data: next, version, updated_by: ctx.me.id, updated_at: now });
    if (error) return { ok: false, error: error.code === "23505" ? "Someone else saved the brand kit a moment ago. Reload, then make your change again." : "Couldn't save the brand kit." };
  }
  await bumpBriefing(ctx, clientId);
  return { ok: true, version, before: existing.kit };
}

/** Saves the whole kit (colours, fonts, voice, imagery, links). Assets are kept as they are. */
export async function saveBrandKit(clientId: string, input: unknown, baseVersion: number): Promise<ActionResult<{ version: number }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const existing = await current(ctx, clientId);
  // Files are added and removed on their own (they need uploads); a save never drops one.
  const next = { ...cleanBrand(input), assets: existing.kit.assets };
  const saved = await write(ctx, clientId, next, Number(baseVersion) || 0);
  if (!saved.ok) return saved;
  const changes = describeBrandChange(saved.before, next);
  if (changes.length) await recordClientEvent({ orgId: ctx.orgId, clientId, type: "brand.saved", actor: actor(ctx), data: { version: saved.version, changes, colors: next.colors.slice(0, 6).map((c) => c.hex) } });
  revalidateClient(clientId);
  return { ok: true, version: saved.version };
}

/** Puts an older version back (as a new version, so the current one is kept too). */
export async function restoreBrandVersion(clientId: string, version: number, baseVersion: number): Promise<ActionResult<{ version: number }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const { data: old } = await ctx.admin.from("client_brand_versions").select("data").eq("client_id", clientId).eq("version", Number(version)).maybeSingle();
  if (!old) return { ok: false, error: "That version isn't there any more." };
  const existing = await current(ctx, clientId);
  // Files that were removed since can't come back; the rest of the old kit does.
  const restored = { ...cleanBrand(old.data), assets: existing.kit.assets };
  const saved = await write(ctx, clientId, restored, Number(baseVersion) || 0);
  if (!saved.ok) return saved;
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "brand.restored", actor: actor(ctx), data: { from: Number(version), version: saved.version, changes: describeBrandChange(saved.before, restored) } });
  revalidateClient(clientId);
  return { ok: true, version: saved.version };
}

const ASSET_KINDS = new Set(BRAND_ASSET_KINDS.map((k) => k.key));

/** Uploaded files become logos, references, the guide … of the brand kit. */
export async function addBrandAssets(clientId: string, fileIds: string[], kind: string, baseVersion: number): Promise<ActionResult<{ version: number }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const ids = (Array.isArray(fileIds) ? fileIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 20);
  if (ids.length === 0) return { ok: false, error: "No files to add." };
  const assetKind: BrandAssetKind = ASSET_KINDS.has(kind as BrandAssetKind) ? (kind as BrandAssetKind) : "other";
  const existing = await current(ctx, clientId);
  if (existing.kit.assets.length + ids.length > MAX_BRAND_ASSETS) return { ok: false, error: `The brand kit holds ${MAX_BRAND_ASSETS} files. Remove some first.` };
  await attachFiles(ctx.admin, { fileIds: ids, ownerType: "client_brand", ownerId: clientId, uploadedBy: ctx.me.id, organizationId: ctx.orgId });
  // Only files that really are this client's brand files now.
  const { data: attached } = await ctx.admin.from("files").select("id, name").in("id", ids).eq("owner_type", "client_brand").eq("owner_id", clientId).eq("status", "attached");
  const added = (attached ?? []).map((f) => ({ fileId: f.id as string, kind: assetKind, label: (f.name as string).replace(/\.[^.]+$/, "").slice(0, 80) }));
  if (added.length === 0) return { ok: false, error: "The upload didn't finish. Try again." };
  const next = { ...existing.kit, assets: [...existing.kit.assets, ...added] };
  const saved = await write(ctx, clientId, next, Number(baseVersion) || existing.version);
  if (!saved.ok) return saved;
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "brand.saved", actor: actor(ctx), data: { version: saved.version, changes: [`${added.length} ${BRAND_ASSET_KINDS.find((k) => k.key === assetKind)?.label.toLowerCase() ?? "file"}${added.length === 1 ? "" : "s"} added`], files: added.map((a) => a.label) } });
  revalidateClient(clientId);
  return { ok: true, version: saved.version };
}

/** Renames an asset or changes its kind. */
export async function updateBrandAsset(clientId: string, fileId: string, input: { kind: string; label: string }, baseVersion: number): Promise<ActionResult<{ version: number }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const existing = await current(ctx, clientId);
  if (!existing.kit.assets.some((a) => a.fileId === fileId)) return { ok: false, error: "File not found." };
  const next = {
    ...existing.kit,
    assets: existing.kit.assets.map((a) =>
      a.fileId === fileId
        ? { ...a, kind: ASSET_KINDS.has(input.kind as BrandAssetKind) ? (input.kind as BrandAssetKind) : a.kind, label: typeof input.label === "string" && input.label.trim() ? input.label.trim().slice(0, 80) : a.label }
        : a,
    ),
  };
  const saved = await write(ctx, clientId, next, Number(baseVersion) || 0);
  if (!saved.ok) return saved;
  revalidateClient(clientId);
  return { ok: true, version: saved.version };
}

/** Removes a file from the brand kit and deletes it. */
export async function removeBrandAsset(clientId: string, fileId: string, baseVersion: number): Promise<ActionResult<{ version: number }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(fileId)) return { ok: false, error: "File not found." };
  const existing = await current(ctx, clientId);
  const asset = existing.kit.assets.find((a) => a.fileId === fileId);
  if (!asset) return { ok: false, error: "File not found." };
  const next = { ...existing.kit, assets: existing.kit.assets.filter((a) => a.fileId !== fileId) };
  const saved = await write(ctx, clientId, next, Number(baseVersion) || 0);
  if (!saved.ok) return saved;
  const { data: file } = await ctx.admin.from("files").select("id").eq("id", fileId).eq("owner_type", "client_brand").eq("owner_id", clientId).maybeSingle();
  if (file) await removeFiles(ctx.admin, [fileId]);
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "brand.saved", actor: actor(ctx), data: { version: saved.version, changes: [`Removed ${asset.label ?? "a file"}`] } });
  revalidateClient(clientId);
  return { ok: true, version: saved.version };
}
