import { cache } from "react";
import { clientContext, gateClient } from "@/lib/clients/access";
import { EMPTY_BRAND, cleanBrand, type BrandKit } from "@/lib/clients/brand";
import { isDiscipline, isRuleAudience, type Discipline } from "@/lib/clients/disciplines";
import type { BriefingStatus, ChannelPlatform, ClientChannel, ClientContact, ClientRule, ContactApproval, ContactChannel, TimelinePerson } from "@/lib/clients/model";
import { listFilesFor, type StoredFile } from "@/lib/storage/files";

// What the crew needs to know about a client: rules, contacts, channels,
// the brand kit and whether they have read the latest briefing.

export const getClientRules = cache(async (clientId: string): Promise<ClientRule[]> => {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return [];
  const { data } = await ctx.admin
    .from("client_rules")
    .select("id, body, discipline, pinned, created_by, created_at, updated_at")
    .eq("client_id", clientId)
    .is("archived_at", null)
    .order("pinned", { ascending: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(200);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    body: r.body as string,
    discipline: isRuleAudience(r.discipline) ? r.discipline : "everyone",
    pinned: Boolean(r.pinned),
    createdBy: (r.created_by as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  }));
});

export const getClientContacts = cache(async (clientId: string): Promise<ClientContact[]> => {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return [];
  const { data } = await ctx.admin
    .from("client_contacts")
    .select("id, name, role, email, phone, preferred_channel, approves, notes, is_primary, updated_at")
    .eq("client_id", clientId)
    .order("is_primary", { ascending: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(100);
  return (data ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    role: (c.role as string | null) ?? null,
    email: (c.email as string | null) ?? null,
    phone: (c.phone as string | null) ?? null,
    preferredChannel: (c.preferred_channel as ContactChannel | null) ?? null,
    approves: ((c.approves as string[] | null) ?? []) as ContactApproval[],
    notes: (c.notes as string | null) ?? null,
    isPrimary: Boolean(c.is_primary),
    updatedAt: c.updated_at as string,
  }));
});

export const getClientChannels = cache(async (clientId: string): Promise<ClientChannel[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const gate = await gateClient(ctx, clientId);
  if (!gate) return [];
  const { data } = await ctx.admin
    .from("client_channels")
    .select("id, platform, handle, url, cadence, notes, vault_entry_id, updated_at, vault:client_vault!client_channels_vault_entry_id_fkey(label)")
    .eq("client_id", clientId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(100);
  return (data ?? []).map((c) => {
    const vault = Array.isArray(c.vault) ? c.vault[0] : c.vault;
    return {
      id: c.id as string,
      platform: c.platform as ChannelPlatform,
      handle: (c.handle as string | null) ?? null,
      url: (c.url as string | null) ?? null,
      cadence: (c.cadence as string | null) ?? null,
      notes: (c.notes as string | null) ?? null,
      vaultEntryId: (c.vault_entry_id as string | null) ?? null,
      // The login's name only for people who may open the vault.
      vaultEntryLabel: gate.vault ? ((vault as { label?: string } | null)?.label ?? null) : null,
      updatedAt: c.updated_at as string,
    };
  });
});

export interface ClientBrand {
  kit: BrandKit;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
  /** The files behind kit.assets, by id. */
  files: Record<string, Pick<StoredFile, "id" | "name" | "contentType" | "sizeBytes">>;
  versions: { version: number; savedAt: string; savedBy: string | null }[];
}

export const getClientBrand = cache(async (clientId: string): Promise<ClientBrand> => {
  const ctx = await clientContext();
  const empty: ClientBrand = { kit: EMPTY_BRAND, version: 0, updatedAt: null, updatedBy: null, files: {}, versions: [] };
  if (!ctx || !(await gateClient(ctx, clientId))) return empty;
  const [{ data: row }, { data: versions }, fileMap] = await Promise.all([
    ctx.admin.from("client_brand").select("data, version, updated_at, updated_by, editor:profiles!client_brand_updated_by_fkey(full_name)").eq("client_id", clientId).maybeSingle(),
    ctx.admin.from("client_brand_versions").select("version, saved_at, saver:profiles!client_brand_versions_saved_by_fkey(full_name)").eq("client_id", clientId).order("version", { ascending: false }).limit(20),
    listFilesFor(ctx.admin, "client_brand", [clientId]),
  ]);
  const files: ClientBrand["files"] = {};
  for (const f of fileMap.get(clientId) ?? []) files[f.id] = { id: f.id, name: f.name, contentType: f.contentType, sizeBytes: f.sizeBytes };
  const kit = cleanBrand(row?.data ?? {});
  // An asset whose file is gone is not shown.
  kit.assets = kit.assets.filter((a) => files[a.fileId]);
  const editor = Array.isArray(row?.editor) ? row?.editor[0] : row?.editor;
  return {
    kit,
    version: (row?.version as number | undefined) ?? 0,
    updatedAt: (row?.updated_at as string | undefined) ?? null,
    updatedBy: (editor as { full_name?: string } | null)?.full_name ?? null,
    files,
    versions: (versions ?? []).map((v) => {
      const saver = Array.isArray(v.saver) ? v.saver[0] : v.saver;
      return { version: v.version as number, savedAt: v.saved_at as string, savedBy: (saver as { full_name?: string } | null)?.full_name ?? null };
    }),
  };
});

/** Has this person read the briefing since the brand kit or a pinned rule last changed? */
export const getBriefingStatus = cache(async (clientId: string): Promise<BriefingStatus> => {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return { updatedAt: null, readAt: null, upToDate: true };
  const [{ data: client }, { data: read }] = await Promise.all([
    ctx.admin.from("clients").select("briefing_updated_at").eq("id", clientId).maybeSingle(),
    ctx.admin.from("client_briefing_reads").select("read_at").eq("client_id", clientId).eq("profile_id", ctx.me.id).maybeSingle(),
  ]);
  const updatedAt = (client?.briefing_updated_at as string | null) ?? null;
  const readAt = (read?.read_at as string | null) ?? null;
  return { updatedAt, readAt, upToDate: !updatedAt || (readAt !== null && readAt >= updatedAt) };
});

/** Crew read status, for the crew card: who has read the latest briefing. */
export const getCrewBriefingReads = cache(async (clientId: string): Promise<Record<string, string>> => {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return {};
  const { data } = await ctx.admin.from("client_briefing_reads").select("profile_id, read_at").eq("client_id", clientId);
  return Object.fromEntries((data ?? []).map((r) => [r.profile_id as string, r.read_at as string]));
});

/** This person's discipline on the client (their crew seat), if any. */
export const getMyDiscipline = cache(async (clientId: string): Promise<Discipline | null> => {
  const ctx = await clientContext();
  if (!ctx) return null;
  const { data } = await ctx.admin.from("client_managers").select("discipline").eq("client_id", clientId).eq("profile_id", ctx.me.id).maybeSingle();
  return isDiscipline(data?.discipline) ? data.discipline : null;
});

/**
 * Everyone who may see the client: its crew, owners and admins, and people
 * with every client. Who can be @mentioned in an update.
 */
export const getClientAudience = cache(async (clientId: string): Promise<TimelinePerson[]> => {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return [];
  const [{ data: crew }, { data: wide }] = await Promise.all([
    ctx.admin.from("client_managers").select("profile_id").eq("client_id", clientId),
    ctx.admin
      .from("profiles")
      .select("id")
      .eq("organization_id", ctx.orgId)
      .eq("is_active", true)
      .is("archived_at", null)
      .or("role.in.(owner,admin),client_access.eq.all"),
  ]);
  const ids = [...new Set([...(crew ?? []).map((r) => r.profile_id as string), ...(wide ?? []).map((r) => r.id as string)])];
  if (ids.length === 0) return [];
  const { data } = await ctx.admin
    .from("profiles")
    .select("id, full_name, avatar")
    .in("id", ids)
    .eq("organization_id", ctx.orgId)
    .eq("is_active", true)
    .is("archived_at", null);
  return (data ?? [])
    .map((p) => ({ id: p.id as string, name: (p.full_name as string) ?? "Someone", avatar: p.avatar ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export interface PinnedNote {
  id: string;
  kind: string;
  body: string;
  authorName: string | null;
  createdAt: string;
}

/** Updates pinned to the top of the Overview. */
export const getPinnedNotes = cache(async (clientId: string): Promise<PinnedNote[]> => {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return [];
  const { data } = await ctx.admin
    .from("client_notes")
    .select("id, kind, body, created_at, author:profiles!client_notes_author_id_fkey(full_name)")
    .eq("client_id", clientId)
    .eq("pinned", true)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(5);
  return (data ?? []).map((n) => {
    const author = Array.isArray(n.author) ? n.author[0] : n.author;
    return { id: n.id as string, kind: n.kind as string, body: n.body as string, authorName: (author as { full_name?: string } | null)?.full_name ?? null, createdAt: n.created_at as string };
  });
});
