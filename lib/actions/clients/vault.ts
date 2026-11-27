"use server";

import { recordClientEvent } from "@/lib/clients/events";

import { logClientActivity } from "@/lib/clients/client-activity";
import { revalidatePath } from "next/cache";
import { canSeeSensitive, clientContext, gateClient } from "@/lib/clients/access";
import { decryptSecret, encryptSecret, isVaultConfigured } from "@/lib/clients/vault-crypto";
import { getAuthAssurance } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security/rate-limit";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

type VaultGate = { ctx: NonNullable<Awaited<ReturnType<typeof clientContext>>>; gate: NonNullable<Awaited<ReturnType<typeof gateClient>>> };

/**
 * Who may touch the vault: owners, admins and the client's own account
 * managers, signed in with two-step (an authenticator code this session).
 * A password alone, phished or reused, must not open the vault.
 */
async function vaultGate(clientId: string): Promise<VaultGate | { error: string }> {
  const ctx = await clientContext();
  if (!ctx) return { error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate || !canSeeSensitive(ctx, gate)) return { error: "Only owners, admins and crew members with Vault can use this client's vault." };
  const assurance = await getAuthAssurance();
  if (!assurance?.twoStep) return { error: "The vault needs two-step sign-in. Turn it on in Settings, then sign in again." };
  if (!assurance.aal2) return { error: "Sign out and in again with your authenticator code to open the vault." };
  return { ctx, gate };
}

export async function addVaultEntry(clientId: string, input: { label: string; username: string; secret: string; url: string; notes: string }): Promise<Result> {
  const v = await vaultGate(clientId);
  if ("error" in v) return { ok: false, error: v.error };
  if (!isVaultConfigured()) return { ok: false, error: "The vault isn't set up: add VAULT_KEY (32 bytes, base64) to the environment." };
  const label = text(input.label, 120);
  const secret = typeof input.secret === "string" ? input.secret.slice(0, 4000) : "";
  if (!label || !secret) return { ok: false, error: "A label and the secret are needed." };
  const { error } = await v.ctx.admin.from("client_vault").insert({
    organization_id: v.ctx.orgId,
    client_id: clientId,
    label,
    username: text(input.username, 200) || null,
    secret_enc: encryptSecret(secret),
    url: text(input.url, 300) || null,
    notes: text(input.notes, 2000) || null,
    created_by: v.ctx.me.id,
  });
  if (error) return { ok: false, error: "Couldn't save the entry." };
  await recordClientEvent({ orgId: v.ctx.orgId, clientId, type: "vault.changed", actor: { id: v.ctx.me.id, name: v.ctx.me.full_name }, data: { action: "added", label } });
  revalidatePath(`/clients/${clientId}/vault`);
  revalidatePath("/vault");
  return { ok: true };
}

export async function updateVaultEntry(clientId: string, entryId: string, input: { label: string; username: string; secret: string; url: string; notes: string }): Promise<Result> {
  const v = await vaultGate(clientId);
  if ("error" in v) return { ok: false, error: v.error };
  const label = text(input.label, 120);
  if (!label) return { ok: false, error: "A label is needed." };
  const patch: Record<string, unknown> = {
    label,
    username: text(input.username, 200) || null,
    url: text(input.url, 300) || null,
    notes: text(input.notes, 2000) || null,
    updated_at: new Date().toISOString(),
  };
  if (typeof input.secret === "string" && input.secret) {
    if (!isVaultConfigured()) return { ok: false, error: "The vault isn't set up (VAULT_KEY)." };
    patch.secret_enc = encryptSecret(input.secret.slice(0, 4000));
  }
  const { error } = await v.ctx.admin.from("client_vault").update(patch).eq("id", entryId).eq("client_id", clientId);
  if (error) return { ok: false, error: "Couldn't save the entry." };
  await recordClientEvent({ orgId: v.ctx.orgId, clientId, type: "vault.changed", actor: { id: v.ctx.me.id, name: v.ctx.me.full_name }, data: { action: patch.secret_enc ? "secret changed" : "edited", label } });
  revalidatePath(`/clients/${clientId}/vault`);
  revalidatePath("/vault");
  return { ok: true };
}

export async function deleteVaultEntry(clientId: string, entryId: string): Promise<Result> {
  const v = await vaultGate(clientId);
  if ("error" in v) return { ok: false, error: v.error };
  const { data: removed } = await v.ctx.admin.from("client_vault").delete().eq("id", entryId).eq("client_id", clientId).select("label").maybeSingle();
  if (removed) await recordClientEvent({ orgId: v.ctx.orgId, clientId, type: "vault.changed", actor: { id: v.ctx.me.id, name: v.ctx.me.full_name }, data: { action: "removed", label: removed.label } });
  revalidatePath(`/clients/${clientId}/vault`);
  revalidatePath("/vault");
  return { ok: true };
}

/** The secret, decrypted for this one request. Every reveal is logged with who and what. */
export async function revealVaultEntry(clientId: string, entryId: string): Promise<Result<{ secret: string }>> {
  const v = await vaultGate(clientId);
  if ("error" in v) return { ok: false, error: v.error };
  // A person reads a handful of logins in a sitting, never hundreds.
  const hits = rateLimit(`vault-reveal:${v.ctx.me.id}`, 40, 10 * 60_000);
  if (!hits.ok) return { ok: false, error: `Too many reveals in a short time. Try again in ${Math.ceil(hits.retryAfterSeconds / 60)} min.` };
  const { data } = await v.ctx.admin.from("client_vault").select("label, secret_enc").eq("id", entryId).eq("client_id", clientId).maybeSingle();
  if (!data) return { ok: false, error: "Entry not found." };
  let secret: string;
  try {
    secret = decryptSecret(data.secret_enc);
  } catch {
    return { ok: false, error: "This entry can't be read with the current VAULT_KEY." };
  }
  await logClientActivity({ orgId: v.ctx.orgId, eventType: "client_vault_revealed", actorId: v.ctx.me.id, actorName: v.ctx.me.full_name, entityType: "client", entityId: clientId, entityName: v.gate.name, metadata: { label: data.label, entryId } });
  return { ok: true, secret };
}
