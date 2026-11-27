import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { isLeader } from "@/lib/helpers/access";
import type { Profile } from "@/types/profile";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Release switch for the whole client side (Clients, Invoices, Proposals,
 * Vault). Until CLIENTS_ENABLED=true only owners see it, whatever access
 * they were granted, so it can be tried on the live site before staff get
 * it. Every page, query, action, export and the palette go through
 * clientContext() or hasClientAccess() below, so this is the one gate.
 */
export function clientsReleased(): boolean {
  return process.env.CLIENTS_ENABLED === "true";
}

function passesRelease(role: string): boolean {
  return clientsReleased() || role === "owner";
}

/**
 * Who is asking and what they may do on the client side. Every client
 * query and action starts here; RLS mirrors the same rules for reads.
 */
export interface ClientContext {
  me: Profile;
  admin: AdminClient;
  orgId: string;
  /** Owner or admin: everything. */
  leader: boolean;
  /** none · assigned · all (leaders count as all). */
  access: "none" | "assigned" | "all";
  finance: boolean;
  documents: boolean;
}

export async function clientContext(): Promise<ClientContext | null> {
  const me = await getCurrentProfile();
  if (!me || !me.is_active || !me.organization_id) return null;
  if (!passesRelease(me.role)) return null;
  const leader = isLeader(me.role);
  const access = leader ? "all" : me.client_access;
  if (access === "none") return null;
  return {
    me,
    admin: createAdminClient(),
    orgId: me.organization_id,
    leader,
    access,
    finance: leader || me.finance,
    documents: leader || me.documents,
  };
}

/** Client access decides whether the Clients group shows at all. */
export function hasClientAccess(profile: Pick<Profile, "role" | "client_access">): boolean {
  if (!passesRelease(profile.role)) return false;
  return isLeader(profile.role) || profile.client_access !== "none";
}

export function canSeeFinance(profile: Pick<Profile, "role" | "finance">): boolean {
  return isLeader(profile.role) || profile.finance;
}

export function canDraftDocuments(profile: Pick<Profile, "role" | "documents">): boolean {
  return isLeader(profile.role) || profile.documents;
}

/** Ids of the clients an "assigned" person manages. */
export async function managedClientIds(ctx: ClientContext): Promise<string[]> {
  const { data } = await ctx.admin.from("client_managers").select("client_id").eq("profile_id", ctx.me.id);
  return (data ?? []).map((row) => row.client_id as string);
}

export interface ClientGate {
  id: string;
  name: string;
  status: string;
  currency: string;
  organizationId: string;
  /** This person is one of its account managers. */
  manages: boolean;
}

/** The client if it is in this organization and this person may see it; else null. */
export async function gateClient(ctx: ClientContext, clientId: string): Promise<ClientGate | null> {
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  const [{ data: client }, { data: manager }] = await Promise.all([
    ctx.admin.from("clients").select("id, name, status, currency, organization_id").eq("id", clientId).maybeSingle(),
    ctx.admin.from("client_managers").select("client_id").eq("client_id", clientId).eq("profile_id", ctx.me.id).maybeSingle(),
  ]);
  if (!client || client.organization_id !== ctx.orgId) return null;
  const manages = Boolean(manager);
  if (ctx.access === "assigned" && !manages) return null;
  return { id: client.id, name: client.name, status: client.status, currency: client.currency, organizationId: client.organization_id, manages };
}

/** Sensitive sections and the vault: leaders and the client's own account managers. */
export function canSeeSensitive(ctx: ClientContext, client: ClientGate): boolean {
  return ctx.leader || client.manages;
}

/** Creating clients and changing who manages them: leaders and "all clients" people. */
export function canManageClients(ctx: ClientContext): boolean {
  return ctx.leader || ctx.access === "all";
}
