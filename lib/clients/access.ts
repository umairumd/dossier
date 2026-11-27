import { cache } from "react";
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
 * clientContext() or clientNav() below, so this is the one gate.
 */
export function clientsReleased(): boolean {
  return process.env.CLIENTS_ENABLED === "true";
}

function passesRelease(role: string): boolean {
  return clientsReleased() || role === "owner";
}

/**
 * Of these people, the ones who may hear about clients: everyone once the
 * client side is released, only owners before. Every client notification
 * goes through this, so nobody is told about a page they can't open.
 */
export async function whoHearsAboutClients(admin: AdminClient, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0 || clientsReleased()) return unique;
  const { data } = await admin.from("profiles").select("id").in("id", unique).eq("role", "owner");
  return (data ?? []).map((row) => row.id as string);
}

/**
 * Which of these people can see one client, so a client task can be given
 * to them: anyone on its crew, plus owners, admins and "all clients" people.
 */
export async function peopleWhoSeeClient(admin: AdminClient, orgId: string, clientId: string, ids: string[]): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Set();
  const [{ data: seats }, { data: wide }] = await Promise.all([
    admin.from("client_managers").select("profile_id").eq("client_id", clientId).in("profile_id", unique),
    admin.from("profiles").select("id").in("id", unique).eq("organization_id", orgId).eq("is_active", true).or("role.in.(owner,admin),client_access.eq.all"),
  ]);
  return new Set([...(seats ?? []).map((r) => r.profile_id as string), ...(wide ?? []).map((r) => r.id as string)]);
}

/** A person's seat on one client's crew. */
export interface CrewSeat {
  role: "lead" | "member";
  /** The client's logins, Pricing and Internal notes. */
  vault: boolean;
  /** The client's invoices and money. */
  invoices: boolean;
}

/**
 * Who is asking and what they may do on the client side. Every client
 * query and action starts here; RLS mirrors the same rules for reads
 * (can_see_client, can_bill_client, the client_vault policy).
 *
 * Seeing a client: owners and admins, people with Clients "all", and anyone
 * on its crew. Billing it: leaders, people with Finance (every invoice), and
 * crew members with the invoices switch. Its vault: leaders and crew members
 * with the vault switch. Proposals: anyone who sees the client.
 */
export interface ClientContext {
  me: Profile;
  admin: AdminClient;
  orgId: string;
  /** Owner or admin: everything. */
  leader: boolean;
  /** all: every client; assigned: the clients whose crew they are on. */
  access: "assigned" | "all";
  /** Finance on every invoice (leaders, or the person-level Finance grant). */
  finance: boolean;
  /** Proposals and agreements: everyone who sees a client may draft them. */
  documents: boolean;
  /** Their seats, by client id. */
  crew: Map<string, CrewSeat>;
  /** Any invoices at all: Finance, or the invoices switch on some client. */
  billsAny: boolean;
  /** Any vault at all: leaders, or the vault switch on some client. */
  vaultAny: boolean;
}

export const clientContext = cache(async (): Promise<ClientContext | null> => {
  const me = await getCurrentProfile();
  if (!me || !me.is_active || !me.organization_id) return null;
  if (!passesRelease(me.role)) return null;
  const admin = createAdminClient();
  const leader = isLeader(me.role);
  const { data: seats } = await admin
    .from("client_managers")
    .select("client_id, role, vault, invoices, client:clients!client_managers_client_id_fkey(organization_id)")
    .eq("profile_id", me.id);
  type SeatRow = {
    client_id: string;
    role: string | null;
    vault: boolean | null;
    invoices: boolean | null;
    client: { organization_id: string } | { organization_id: string }[] | null;
  };
  const crew = new Map<string, CrewSeat>();
  for (const row of (seats ?? []) as unknown as SeatRow[]) {
    const client = Array.isArray(row.client) ? row.client[0] : row.client;
    if (client?.organization_id !== me.organization_id) continue;
    crew.set(row.client_id, { role: row.role === "lead" ? "lead" : "member", vault: Boolean(row.vault), invoices: Boolean(row.invoices) });
  }
  const access = leader || me.client_access === "all" ? "all" : crew.size > 0 || me.client_access === "assigned" ? "assigned" : null;
  if (!access) return null;
  const finance = leader || me.finance;
  const seatList = [...crew.values()];
  return {
    me,
    admin,
    orgId: me.organization_id,
    leader,
    access,
    finance,
    documents: true,
    crew,
    billsAny: finance || seatList.some((seat) => seat.invoices),
    vaultAny: leader || seatList.some((seat) => seat.vault),
  };
});

/** What the sidebar and the section layouts show. */
export async function clientNav(): Promise<{ clients: boolean; invoices: boolean; proposals: boolean; vault: boolean }> {
  const ctx = await clientContext();
  if (!ctx) return { clients: false, invoices: false, proposals: false, vault: false };
  return { clients: true, invoices: ctx.billsAny, proposals: ctx.documents, vault: ctx.vaultAny };
}

/** This client's invoices and money. */
export function canBill(ctx: ClientContext, clientId: string): boolean {
  return ctx.finance || Boolean(ctx.crew.get(clientId)?.invoices);
}

/** This client's logins, Pricing and Internal notes. */
export function canOpenVault(ctx: ClientContext, clientId: string): boolean {
  return ctx.leader || Boolean(ctx.crew.get(clientId)?.vault);
}

/** Ids of the clients with the invoices switch on (for people without Finance). */
export function billableClientIds(ctx: ClientContext): string[] {
  return [...ctx.crew.entries()].filter(([, seat]) => seat.invoices).map(([id]) => id);
}

/** Ids of the clients with the vault switch on. */
export function vaultClientIds(ctx: ClientContext): string[] {
  return [...ctx.crew.entries()].filter(([, seat]) => seat.vault).map(([id]) => id);
}

/** Ids of the clients whose crew this person is on. */
export async function managedClientIds(ctx: ClientContext): Promise<string[]> {
  return [...ctx.crew.keys()];
}

export interface ClientGate {
  id: string;
  name: string;
  status: string;
  currency: string;
  organizationId: string;
  /** This person is on the client's crew. */
  onCrew: boolean;
  /** May open the client's logins, Pricing and Internal notes. */
  vault: boolean;
  /** May see and create the client's invoices. */
  invoices: boolean;
}

/** The client if it is in this organization and this person may see it; else null. */
// Cached per request: one client page asks this a dozen times (every
// query and card gates the client), so it is one database read.
export const gateClient = cache(async (ctx: ClientContext, clientId: string): Promise<ClientGate | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  const { data: client } = await ctx.admin.from("clients").select("id, name, status, currency, organization_id").eq("id", clientId).maybeSingle();
  if (!client || client.organization_id !== ctx.orgId) return null;
  const seat = ctx.crew.get(clientId);
  if (ctx.access === "assigned" && !seat) return null;
  return {
    id: client.id,
    name: client.name,
    status: client.status,
    currency: client.currency,
    organizationId: client.organization_id,
    onCrew: Boolean(seat),
    vault: canOpenVault(ctx, clientId),
    invoices: canBill(ctx, clientId),
  };
});

/** Sensitive sections and the vault: leaders and crew members with the vault switch. */
export function canSeeSensitive(_ctx: ClientContext, client: ClientGate): boolean {
  return client.vault;
}

/** Creating clients and changing who is on a crew: leaders and "all clients" people. */
export function canManageClients(ctx: ClientContext): boolean {
  return ctx.leader || ctx.access === "all";
}
