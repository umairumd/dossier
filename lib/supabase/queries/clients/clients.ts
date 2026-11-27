import { cache } from "react";
import type { ActivityLogEntry } from "@/types/activity";
import { canBill, clientContext, gateClient, managedClientIds, canSeeSensitive, vaultClientIds, type ClientContext } from "@/lib/clients/access";
import { CLIENT_SECTIONS, sectionFilled } from "@/lib/clients/sections";
import type {
  ClientManager,
  CrewMember,
  ClientRow,
  ClientSection,
  ClientStatus,
  FeedbackEntry,
  FeedbackQuestion,
  HealthStatus,
  VaultEntry,
} from "@/lib/clients/types";

const CLIENT_COLUMNS =
  "id, name, status, contact_name, email, phone, website, location, currency, services, summary, health_score, health_status, health_updated_at, started_on, created_at, updated_at, archived_at";

type ClientDbRow = {
  id: string;
  name: string;
  status: ClientStatus;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  location: string | null;
  currency: string;
  services: string[] | null;
  summary: string | null;
  health_score: number | null;
  health_status: HealthStatus | null;
  health_updated_at: string | null;
  started_on: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

function toRow(row: ClientDbRow, crew: CrewMember[], extra: { lastActivityAt: string | null; openInvoices: number; overdueInvoices: number }): ClientRow {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone,
    website: row.website,
    location: row.location,
    currency: row.currency,
    services: row.services ?? [],
    summary: row.summary,
    healthScore: row.health_score,
    healthStatus: row.health_status,
    healthUpdatedAt: row.health_updated_at,
    startedOn: row.started_on,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    crew,
    ...extra,
  };
}

/** The crew of each client: leads first, then by name. Owners and admins count as having both switches. */
async function managersFor(ctx: ClientContext, clientIds: string[]): Promise<Map<string, CrewMember[]>> {
  const out = new Map<string, CrewMember[]>();
  if (clientIds.length === 0) return out;
  const { data } = await ctx.admin
    .from("client_managers")
    .select("client_id, role, vault, invoices, profiles(id, full_name, avatar, designation, role, is_active, archived_at)")
    .in("client_id", clientIds);
  type P = { id: string; full_name: string; avatar: unknown | null; designation: string | null; role: string; is_active: boolean; archived_at: string | null };
  for (const row of (data ?? []) as unknown as { client_id: string; role: string | null; vault: boolean | null; invoices: boolean | null; profiles: P | P[] | null }[]) {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    if (!profile || !profile.is_active || profile.archived_at) continue;
    const leader = profile.role === "owner" || profile.role === "admin";
    const list = out.get(row.client_id) ?? [];
    list.push({
      id: profile.id,
      full_name: profile.full_name,
      avatar: profile.avatar,
      designation: profile.designation,
      leader,
      crewRole: row.role === "lead" ? "lead" : "member",
      vault: leader || Boolean(row.vault),
      invoices: leader || Boolean(row.invoices),
    });
    out.set(row.client_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => (a.crewRole === b.crewRole ? a.full_name.localeCompare(b.full_name) : a.crewRole === "lead" ? -1 : 1));
  return out;
}

/** Every client this person may see, with managers and a little status. */
export const listClients = cache(async (): Promise<ClientRow[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  let query = ctx.admin.from("clients").select(CLIENT_COLUMNS).eq("organization_id", ctx.orgId).order("name");
  if (ctx.access === "assigned") {
    const ids = await managedClientIds(ctx);
    if (ids.length === 0) return [];
    query = query.in("id", ids);
  }
  const { data, error } = await query;
  if (error) throw new Error("Failed to load clients.");
  const rows = (data ?? []) as unknown as ClientDbRow[];
  const ids = rows.map((row) => row.id);
  const today = new Date().toISOString().slice(0, 10);
  const [managers, { data: invoices }, { data: activity }] = await Promise.all([
    managersFor(ctx, ids),
    ids.some((id) => canBill(ctx, id))
      ? ctx.admin.from("invoices").select("client_id, status, due_date").in("client_id", ids.filter((id) => canBill(ctx, id))).eq("status", "sent")
      : Promise.resolve({ data: [] as { client_id: string; status: string; due_date: string | null }[] }),
    ids.length
      ? ctx.admin.from("activity_log").select("entity_id, created_at").eq("entity_type", "client").in("entity_id", ids).order("created_at", { ascending: false }).limit(500)
      : Promise.resolve({ data: [] as { entity_id: string; created_at: string }[] }),
  ]);
  const open = new Map<string, number>();
  const overdue = new Map<string, number>();
  for (const row of invoices ?? []) {
    open.set(row.client_id, (open.get(row.client_id) ?? 0) + 1);
    if (row.due_date && row.due_date < today) overdue.set(row.client_id, (overdue.get(row.client_id) ?? 0) + 1);
  }
  const last = new Map<string, string>();
  for (const row of activity ?? []) if (row.entity_id && !last.has(row.entity_id)) last.set(row.entity_id, row.created_at);
  return rows.map((row) =>
    toRow(row, managers.get(row.id) ?? [], {
      lastActivityAt: last.get(row.id) ?? row.updated_at,
      openInvoices: open.get(row.id) ?? 0,
      overdueInvoices: overdue.get(row.id) ?? 0,
    }),
  );
});

export interface ClientDetail extends ClientRow {
  /** This person may see pricing, internal notes and the vault. */
  sensitive: boolean;
  /** This person is on the crew. */
  manages: boolean;
  sectionsFilled: number;
  sectionsTotal: number;
}

export const getClient = cache(async (clientId: string): Promise<ClientDetail | null> => {
  const ctx = await clientContext();
  if (!ctx) return null;
  const gate = await gateClient(ctx, clientId);
  if (!gate) return null;
  const sensitive = canSeeSensitive(ctx, gate);
  const [{ data }, managers, { data: sections }] = await Promise.all([
    ctx.admin.from("clients").select(CLIENT_COLUMNS).eq("id", clientId).maybeSingle(),
    managersFor(ctx, [clientId]),
    ctx.admin.from("client_sections").select("section, content").eq("client_id", clientId),
  ]);
  if (!data) return null;
  const visible = CLIENT_SECTIONS.filter((definition) => sensitive || !definition.sensitive);
  const filled = visible.filter((definition) =>
    sectionFilled(definition, (sections ?? []).find((s) => s.section === definition.key)?.content as Record<string, unknown> | undefined),
  ).length;
  const row = toRow(data as unknown as ClientDbRow, managers.get(clientId) ?? [], { lastActivityAt: null, openInvoices: 0, overdueInvoices: 0 });
  return { ...row, sensitive, manages: gate.onCrew, sectionsFilled: filled, sectionsTotal: visible.length };
});

/** The sections this person may see, with who last saved them. */
export const getClientSections = cache(async (clientId: string): Promise<ClientSection[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const gate = await gateClient(ctx, clientId);
  if (!gate) return [];
  const sensitive = canSeeSensitive(ctx, gate);
  const { data } = await ctx.admin
    .from("client_sections")
    .select("section, content, version, updated_by, updated_at, editor:profiles!client_sections_updated_by_fkey(full_name)")
    .eq("client_id", clientId);
  const allowed = new Set(CLIENT_SECTIONS.filter((d) => sensitive || !d.sensitive).map((d) => d.key));
  type R = { section: string; content: Record<string, unknown>; version: number; updated_by: string | null; updated_at: string; editor: { full_name: string } | { full_name: string }[] | null };
  return ((data ?? []) as unknown as R[])
    .filter((row) => allowed.has(row.section))
    .map((row) => {
      const editor = Array.isArray(row.editor) ? row.editor[0] : row.editor;
      return {
        section: row.section,
        content: row.content ?? {},
        version: row.version,
        updatedBy: row.updated_by,
        updatedByName: editor?.full_name ?? null,
        updatedAt: row.updated_at,
      };
    });
});

export const getFeedbackQuestions = cache(async (): Promise<FeedbackQuestion[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const { data } = await ctx.admin.from("client_feedback_templates").select("questions").eq("organization_id", ctx.orgId).maybeSingle();
  const raw = (data?.questions ?? []) as unknown;
  const questions = Array.isArray(raw)
    ? (raw as FeedbackQuestion[]).filter((q) => q && typeof q.id === "string" && typeof q.label === "string" && (q.kind === "score" || q.kind === "text"))
    : [];
  // Until the organization sets its own, the defaults apply (addFeedback uses the same rule).
  return questions.length > 0 ? questions : DEFAULT_FEEDBACK_QUESTIONS;
});

export const DEFAULT_FEEDBACK_QUESTIONS: FeedbackQuestion[] = [
  { id: "responsiveness", label: "Client responsiveness", kind: "score" },
  { id: "satisfaction", label: "Satisfaction with our work", kind: "score" },
  { id: "payment", label: "Pays on time", kind: "score" },
  { id: "scope", label: "Scope is under control", kind: "score" },
  { id: "highlights", label: "What went well", kind: "text" },
  { id: "concerns", label: "Concerns", kind: "text" },
];

export const getClientFeedback = cache(async (clientId: string): Promise<FeedbackEntry[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const gate = await gateClient(ctx, clientId);
  if (!gate) return [];
  const { data } = await ctx.admin
    .from("client_feedback")
    .select("id, entry_date, scores, notes, author_id, created_at, author:profiles!client_feedback_author_id_fkey(full_name)")
    .eq("client_id", clientId)
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);
  type R = { id: string; entry_date: string; scores: Record<string, number | string>; notes: string | null; author_id: string | null; created_at: string; author: { full_name: string } | { full_name: string }[] | null };
  return ((data ?? []) as unknown as R[]).map((row) => {
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    return { id: row.id, entryDate: row.entry_date, scores: row.scores ?? {}, notes: row.notes, authorId: row.author_id, authorName: author?.full_name ?? null, createdAt: row.created_at };
  });
});

/** Vault entries without their secrets; reveal is a separate action that is logged. */
export const getClientVault = cache(async (clientId: string): Promise<VaultEntry[] | null> => {
  const ctx = await clientContext();
  if (!ctx) return null;
  const gate = await gateClient(ctx, clientId);
  if (!gate || !canSeeSensitive(ctx, gate)) return null;
  const { data } = await ctx.admin
    .from("client_vault")
    .select("id, label, username, url, notes, created_at, updated_at, creator:profiles!client_vault_created_by_fkey(full_name)")
    .eq("client_id", clientId)
    .order("label");
  type R = { id: string; label: string; username: string | null; url: string | null; notes: string | null; created_at: string; updated_at: string; creator: { full_name: string } | { full_name: string }[] | null };
  return ((data ?? []) as unknown as R[]).map((row) => {
    const creator = Array.isArray(row.creator) ? row.creator[0] : row.creator;
    return { id: row.id, label: row.label, username: row.username, url: row.url, notes: row.notes, createdByName: creator?.full_name ?? null, createdAt: row.created_at, updatedAt: row.updated_at };
  });
});

export interface VaultGroup {
  client: { id: string; name: string; status: string };
  entries: VaultEntry[];
}

/**
 * The Vault page: every client whose vault this person may open, with its
 * logins. Owners and admins: every client that has logins. Crew members with
 * the vault switch: those clients, even while still empty. One request for
 * all the logins.
 */
export const getVaultOverview = cache(async (): Promise<VaultGroup[] | null> => {
  const ctx = await clientContext();
  if (!ctx || !ctx.vaultAny) return null;
  const scoped = ctx.leader ? null : vaultClientIds(ctx);
  if (scoped && scoped.length === 0) return [];
  let entriesQuery = ctx.admin
    .from("client_vault")
    .select("id, client_id, label, username, url, notes, created_at, updated_at, creator:profiles!client_vault_created_by_fkey(full_name)")
    .eq("organization_id", ctx.orgId)
    .order("label");
  if (scoped) entriesQuery = entriesQuery.in("client_id", scoped);
  const { data: entryRows } = await entriesQuery;
  type R = { id: string; client_id: string; label: string; username: string | null; url: string | null; notes: string | null; created_at: string; updated_at: string; creator: { full_name: string } | { full_name: string }[] | null };
  const rows = (entryRows ?? []) as unknown as R[];
  const clientIds = scoped ?? [...new Set(rows.map((row) => row.client_id))];
  if (clientIds.length === 0) return [];
  const { data: clients } = await ctx.admin.from("clients").select("id, name, status").eq("organization_id", ctx.orgId).in("id", clientIds).order("name");
  return ((clients ?? []) as { id: string; name: string; status: string }[]).map((client) => ({
    client,
    entries: rows
      .filter((row) => row.client_id === client.id)
      .map((row) => {
        const creator = Array.isArray(row.creator) ? row.creator[0] : row.creator;
        return { id: row.id, label: row.label, username: row.username, url: row.url, notes: row.notes, createdByName: creator?.full_name ?? null, createdAt: row.created_at, updatedAt: row.updated_at };
      }),
  }));
});

/** People who can be on a crew: anyone active in the organization. */
export const getManagerCandidates = cache(async (): Promise<ClientManager[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const { data } = await ctx.admin
    .from("profiles")
    .select("id, full_name, avatar, designation, role")
    .eq("organization_id", ctx.orgId)
    .eq("is_active", true)
    .is("archived_at", null)
    .order("full_name");
  return (data ?? []).map((row) => ({ id: row.id, full_name: row.full_name, avatar: row.avatar, designation: row.designation, leader: row.role === "owner" || row.role === "admin" }));
});

export const getClientActivity = cache(async (clientId: string): Promise<ActivityLogEntry[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const gate = await gateClient(ctx, clientId);
  if (!gate) return [];
  const { data } = await ctx.admin
    .from("activity_log")
    .select("id, org_id, event_type, actor_id, actor_name, target_id, target_name, entity_type, entity_id, entity_name, metadata, created_at")
    .eq("entity_type", "client")
    .eq("entity_id", clientId)
    .order("created_at", { ascending: false })
    .limit(100);
  const sensitive = canSeeSensitive(ctx, gate);
  return ((data ?? []) as ActivityLogEntry[]).filter((row) => sensitive || row.event_type !== "client_vault_revealed");
});
