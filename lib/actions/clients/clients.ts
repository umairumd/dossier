"use server";

import { revalidatePath } from "next/cache";
import { canManageClients, clientContext, gateClient, canSeeSensitive, type ClientContext } from "@/lib/clients/access";
import { CLIENT_STATUSES, type ClientStatus } from "@/lib/clients/types";
import { SECTION_BY_KEY, cleanSectionContent } from "@/lib/clients/sections";
import { isCurrency } from "@/lib/clients/money";
import { logActivity } from "@/lib/helpers/activity-log";
import { deleteFilesFor } from "@/lib/storage/files";
import { createNotification } from "@/lib/notifications/create";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const optional = (value: unknown, max: number) => text(value, max) || null;

function revalidateClient(clientId?: string) {
  revalidatePath("/clients");
  if (clientId) revalidatePath(`/clients/${clientId}`, "layout");
}

export interface ClientInput {
  name: string;
  status?: ClientStatus;
  contactName?: string;
  email?: string;
  phone?: string;
  website?: string;
  location?: string;
  currency?: string;
  services?: string[];
  summary?: string;
  startedOn?: string | null;
}

function cleanInput(input: ClientInput) {
  const status = CLIENT_STATUSES.some((s) => s.key === input.status) ? (input.status as ClientStatus) : "prospect";
  const services = Array.isArray(input.services) ? input.services.map((s) => text(s, 80)).filter(Boolean).slice(0, 20) : [];
  const website = optional(input.website, 300);
  return {
    name: text(input.name, 120),
    status,
    contact_name: optional(input.contactName, 120),
    email: optional(input.email, 200)?.toLowerCase() ?? null,
    phone: optional(input.phone, 40),
    website: website && !/^https?:\/\//i.test(website) ? `https://${website}` : website,
    location: optional(input.location, 120),
    currency: isCurrency(input.currency) ? input.currency : "PKR",
    services,
    summary: optional(input.summary, 2000),
    started_on: typeof input.startedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.startedOn) ? input.startedOn : null,
  };
}

export async function createClient(input: ClientInput, managerIds: string[] = []): Promise<Result<{ id: string }>> {
  const ctx = await clientContext();
  if (!ctx || !canManageClients(ctx)) return { ok: false, error: "You can't add clients." };
  const row = cleanInput(input);
  if (!row.name) return { ok: false, error: "Give the client a name." };
  const { data, error } = await ctx.admin
    .from("clients")
    .insert({ ...row, organization_id: ctx.orgId, created_by: ctx.me.id, archived_at: row.status === "archived" ? new Date().toISOString() : null })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't add the client." };
  await setManagers(ctx, data.id, row.name, managerIds, true);
  void logActivity({ orgId: ctx.orgId, eventType: "client_created", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: data.id, entityName: row.name });
  revalidateClient();
  return { ok: true, id: data.id };
}

export async function updateClient(clientId: string, input: ClientInput): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const row = cleanInput(input);
  if (!row.name) return { ok: false, error: "Give the client a name." };
  const { error } = await ctx.admin
    .from("clients")
    .update({ ...row, updated_at: new Date().toISOString(), archived_at: row.status === "archived" ? new Date().toISOString() : null })
    .eq("id", clientId);
  if (error) return { ok: false, error: "Couldn't save the client." };
  void logActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: row.name, metadata: { status: row.status } });
  revalidateClient(clientId);
  return { ok: true };
}

/** Status changes are instant with Undo; archive is a status too. */
export async function setClientStatus(clientId: string, status: ClientStatus): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  if (!CLIENT_STATUSES.some((s) => s.key === status)) return { ok: false, error: "Unknown status." };
  const { error } = await ctx.admin
    .from("clients")
    .update({ status, archived_at: status === "archived" ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
    .eq("id", clientId);
  if (error) return { ok: false, error: "Couldn't change the status." };
  void logActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { status } });
  revalidateClient(clientId);
  return { ok: true };
}

/**
 * Gone for good: the intake, feedback, vault, invoices, documents and files
 * with it. Owners and admins only, from a dialog that says so.
 */
export async function deleteClient(clientId: string): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx || !ctx.leader) return { ok: false, error: "Only owners and admins can delete a client." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  await deleteFilesFor(ctx.admin, "client", [clientId]);
  const { error } = await ctx.admin.from("clients").delete().eq("id", clientId).eq("organization_id", ctx.orgId);
  if (error) return { ok: false, error: "Couldn't delete the client." };
  void logActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { deleted: true } });
  revalidatePath("/clients", "layout");
  revalidatePath("/invoices", "layout");
  revalidatePath("/documents", "layout");
  return { ok: true };
}

async function setManagers(ctx: ClientContext, clientId: string, clientName: string, managerIds: string[], fresh: boolean) {
  const wanted = [...new Set(managerIds.filter((id) => UUID.test(id)))];
  const { data: current } = fresh ? { data: [] as { profile_id: string }[] } : await ctx.admin.from("client_managers").select("profile_id").eq("client_id", clientId);
  const have = new Set((current ?? []).map((row) => row.profile_id));
  const toAdd = wanted.filter((id) => !have.has(id));
  const toRemove = [...have].filter((id) => !wanted.includes(id));
  if (toAdd.length) {
    // Only people of this organization.
    const { data: people } = await ctx.admin.from("profiles").select("id").in("id", toAdd).eq("organization_id", ctx.orgId);
    const ids = (people ?? []).map((row) => row.id);
    if (ids.length) await ctx.admin.from("client_managers").insert(ids.map((profile_id) => ({ client_id: clientId, profile_id })));
    await Promise.all(
      ids
        .filter((id) => id !== ctx.me.id)
        .map((id) =>
          createNotification({ orgId: ctx.orgId, profileId: id, type: "client_assigned", title: `You're now an account manager of ${clientName}`, body: `Added by ${ctx.me.full_name}.`, entityType: "client", entityId: clientId }),
        ),
    );
  }
  if (toRemove.length) await ctx.admin.from("client_managers").delete().eq("client_id", clientId).in("profile_id", toRemove);
  return { toAdd, toRemove };
}

export async function setClientManagers(clientId: string, managerIds: string[]): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx || !canManageClients(ctx)) return { ok: false, error: "Only owners, admins and people with all clients can change account managers." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const { toAdd, toRemove } = await setManagers(ctx, clientId, gate.name, managerIds, false);
  void logActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { action: "managers_changed", added: toAdd, removed: toRemove } });
  revalidateClient(clientId);
  return { ok: true };
}

/** Saves one intake section; the previous content is kept as a version. */
export async function saveClientSection(clientId: string, section: string, content: unknown): Promise<Result<{ version: number }>> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const definition = SECTION_BY_KEY.get(section);
  if (!definition) return { ok: false, error: "Unknown section." };
  if (definition.sensitive && !canSeeSensitive(ctx, gate)) return { ok: false, error: "Only account managers, owners and admins can edit this section." };
  const cleaned = cleanSectionContent(definition, content);

  const { data: existing } = await ctx.admin.from("client_sections").select("id, content, version").eq("client_id", clientId).eq("section", section).maybeSingle();
  const now = new Date().toISOString();
  let version = 1;
  if (existing) {
    version = existing.version + 1;
    await ctx.admin.from("client_section_versions").insert({ client_id: clientId, section, version: existing.version, content: existing.content, saved_by: ctx.me.id });
    const { error } = await ctx.admin.from("client_sections").update({ content: cleaned, version, updated_by: ctx.me.id, updated_at: now }).eq("id", existing.id);
    if (error) return { ok: false, error: "Couldn't save the section." };
  } else {
    const { error } = await ctx.admin.from("client_sections").insert({ client_id: clientId, section, content: cleaned, version, updated_by: ctx.me.id, updated_at: now });
    if (error) return { ok: false, error: "Couldn't save the section." };
  }
  await ctx.admin.from("clients").update({ updated_at: now }).eq("id", clientId);
  void logActivity({ orgId: ctx.orgId, eventType: "client_section_saved", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { section, title: definition.title, version } });
  revalidateClient(clientId);
  return { ok: true, version };
}
