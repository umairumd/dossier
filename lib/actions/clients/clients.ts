"use server";

import { logClientActivity } from "@/lib/clients/client-activity";
import { isDiscipline } from "@/lib/clients/disciplines";
import { diffFields } from "@/lib/clients/events";
import { revalidatePath } from "next/cache";
import { canManageClients, clientContext, gateClient, canSeeSensitive, whoHearsAboutClients, type ClientContext } from "@/lib/clients/access";
import { CLIENT_STATUSES, type ClientStatus } from "@/lib/clients/types";
import { SECTION_BY_KEY, cleanSectionContent } from "@/lib/clients/sections";
import { isCurrency } from "@/lib/clients/money";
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
  // Picked at creation: on the crew as leads; Vault and Invoices are given in the crew afterwards.
  await syncCrew(ctx, data.id, row.name, managerIds.map((profileId) => ({ profileId, role: "lead", vault: false, invoices: false })), true);
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_created", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: data.id, entityName: row.name });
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
  const { data: before } = await ctx.admin.from("clients").select("*").eq("id", clientId).maybeSingle();
  const { error } = await ctx.admin
    .from("clients")
    .update({ ...row, updated_at: new Date().toISOString(), archived_at: row.status === "archived" ? new Date().toISOString() : null })
    .eq("id", clientId);
  if (error) return { ok: false, error: "Couldn't save the client." };
  const fields = diffFields(before as Record<string, unknown> | null, row as unknown as Record<string, unknown>, {
    name: "Name", status: "Status", contact_name: "Contact", email: "Email", phone: "Phone", website: "Website", location: "Location", currency: "Currency", services: "Services", summary: "Summary", started_on: "Since",
  });
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: row.name, metadata: { status: row.status, fields } });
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
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { status } });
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
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { deleted: true } });
  revalidatePath("/clients", "layout");
  revalidatePath("/invoices", "layout");
  revalidatePath("/documents", "layout");
  return { ok: true };
}

export interface CrewInput {
  profileId: string;
  role: "lead" | "member";
  vault: boolean;
  invoices: boolean;
  /** What they do on this client (design, social …): their briefing and rules follow it. */
  discipline?: string | null;
}

/**
 * Makes the crew exactly `members`: adds, updates and removes seats. Only
 * people of this organization; owners and admins always get both switches
 * (they have everything anyway). New members are told.
 */
async function syncCrew(ctx: ClientContext, clientId: string, clientName: string, members: CrewInput[], fresh: boolean) {
  const byId = new Map<string, CrewInput>();
  for (const m of Array.isArray(members) ? members : []) {
    if (!m || !UUID.test(m.profileId)) continue;
    byId.set(m.profileId, { profileId: m.profileId, role: m.role === "lead" ? "lead" : "member", vault: Boolean(m.vault), invoices: Boolean(m.invoices), discipline: isDiscipline(m.discipline) ? m.discipline : null });
  }
  const ids = [...byId.keys()];
  const { data: people } = ids.length
    ? await ctx.admin.from("profiles").select("id, role, full_name").in("id", ids).eq("organization_id", ctx.orgId)
    : { data: [] as { id: string; role: string; full_name: string }[] };
  const leaders = new Set((people ?? []).filter((p) => p.role === "owner" || p.role === "admin").map((p) => p.id));
  const valid = new Set((people ?? []).map((p) => p.id));
  const wanted = [...byId.values()]
    .filter((m) => valid.has(m.profileId))
    .map((m) => (leaders.has(m.profileId) ? { ...m, vault: true, invoices: true } : m));

  const { data: current } = fresh
    ? { data: [] as { profile_id: string; role: string; vault: boolean; invoices: boolean; discipline: string | null }[] }
    : await ctx.admin.from("client_managers").select("profile_id, role, vault, invoices, discipline").eq("client_id", clientId);
  const have = new Map((current ?? []).map((row) => [row.profile_id as string, row]));
  const added = wanted.filter((m) => !have.has(m.profileId));
  const changed = wanted.filter((m) => {
    const before = have.get(m.profileId);
    return before && (before.role !== m.role || Boolean(before.vault) !== m.vault || Boolean(before.invoices) !== m.invoices || (before.discipline ?? null) !== (m.discipline ?? null));
  });
  const removed = [...have.keys()].filter((id) => !wanted.some((m) => m.profileId === id));

  if (added.length) {
    const told = new Set(await whoHearsAboutClients(ctx.admin, added.map((m) => m.profileId)));
    await ctx.admin.from("client_managers").insert(added.map((m) => ({ client_id: clientId, profile_id: m.profileId, role: m.role, vault: m.vault, invoices: m.invoices, discipline: m.discipline ?? null })));
    await Promise.all(
      added
        .filter((m) => m.profileId !== ctx.me.id && told.has(m.profileId))
        .map((m) =>
          createNotification({ orgId: ctx.orgId, profileId: m.profileId, type: "client_assigned", title: `You're on the crew of ${clientName}`, body: `Added by ${ctx.me.full_name}.`, entityType: "client", entityId: clientId }),
        ),
    );
  }
  for (const m of changed) {
    await ctx.admin.from("client_managers").update({ role: m.role, vault: m.vault, invoices: m.invoices, discipline: m.discipline ?? null }).eq("client_id", clientId).eq("profile_id", m.profileId);
  }
  if (removed.length) await ctx.admin.from("client_managers").delete().eq("client_id", clientId).in("profile_id", removed);
  // Names for the timeline ("Added Bushra Irfan · Design"), looked up once.
  const { data: removedPeople } = removed.length ? await ctx.admin.from("profiles").select("id, full_name").in("id", removed) : { data: [] as { id: string; full_name: string }[] };
  const nameOf = new Map([...(people ?? []), ...(removedPeople ?? [])].map((p) => [p.id as string, (p.full_name as string) ?? "Someone"]));
  const describe = (m: CrewInput) => ({ name: nameOf.get(m.profileId) ?? "Someone", role: m.role, discipline: m.discipline ?? null, vault: m.vault, invoices: m.invoices });
  return {
    added: added.map((m) => m.profileId),
    changed: changed.map((m) => m.profileId),
    removed,
    people: { added: added.map(describe), changed: changed.map(describe), removed: removed.map((id) => ({ name: nameOf.get(id) ?? "Someone" })) },
  };
}

/** Who is on a client's crew and what each may open. Leaders and "all clients" people. */
export async function saveClientCrew(clientId: string, members: CrewInput[]): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx || !canManageClients(ctx)) return { ok: false, error: "Only owners, admins and people with all clients can change a crew." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const { added, changed, removed, people } = await syncCrew(ctx, clientId, gate.name, members, false);
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_edited", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { action: "crew_changed", added, changed, removed, people } });
  revalidateClient(clientId);
  revalidatePath("/vault");
  revalidatePath("/invoices", "layout");
  return { ok: true };
}

/** Saves one intake section; the previous content is kept as a version. */
export async function saveClientSection(clientId: string, section: string, content: unknown, baseVersion?: number): Promise<Result<{ version: number }>> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const definition = SECTION_BY_KEY.get(section);
  if (!definition) return { ok: false, error: "Unknown section." };
  if (definition.sensitive && !canSeeSensitive(ctx, gate)) return { ok: false, error: "Only owners, admins and crew members with Vault can edit this section." };
  const cleaned = cleanSectionContent(definition, content);

  const { data: existing } = await ctx.admin.from("client_sections").select("id, content, version").eq("client_id", clientId).eq("section", section).maybeSingle();
  const now = new Date().toISOString();
  let version = 1;
  // Opened at another version: someone else saved in between.
  if (typeof baseVersion === "number" && (existing?.version ?? 0) !== baseVersion) {
    return { ok: false, error: "Someone else saved this section since you opened it. Close it, reopen to see their changes, then make yours again." };
  }
  if (existing) {
    version = existing.version + 1;
    await ctx.admin.from("client_section_versions").insert({ client_id: clientId, section, version: existing.version, content: existing.content, saved_by: ctx.me.id });
    const { data: saved, error } = await ctx.admin.from("client_sections").update({ content: cleaned, version, updated_by: ctx.me.id, updated_at: now }).eq("id", existing.id).eq("version", existing.version).select("id");
    if (error) return { ok: false, error: "Couldn't save the section." };
    if (!saved?.length) return { ok: false, error: "Someone else saved this section a moment ago. Reopen it to see their changes." };
  } else {
    const { error } = await ctx.admin.from("client_sections").insert({ client_id: clientId, section, content: cleaned, version, updated_by: ctx.me.id, updated_at: now });
    if (error) return { ok: false, error: "Couldn't save the section." };
  }
  await ctx.admin.from("clients").update({ updated_at: now }).eq("id", clientId);
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_section_saved", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { section, title: definition.title, version } });
  revalidateClient(clientId);
  return { ok: true, version };
}
