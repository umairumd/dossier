"use server";

import { actor, bumpBriefing, crewIds, gateFor, notifyPeople, optional, revalidateClient, staleMessage, text, UUID, type ActionResult } from "@/lib/clients/action-helpers";
import { isRuleAudience, DISCIPLINE_LABEL } from "@/lib/clients/disciplines";
import { diffFields, recordClientEvent } from "@/lib/clients/events";
import { createAdminClient } from "@/lib/supabase/admin";
import { CHANNEL_PLATFORMS, CONTACT_APPROVALS, type ChannelPlatform, type ContactApproval, type ContactChannel } from "@/lib/clients/model";

// Rules, contacts and channels: anyone who can see the client keeps them
// up to date (that is the point: shared knowledge). Each edit carries the
// updated_at it was opened with, so two people can't overwrite each other.

/* ---------------- rules ---------------- */

export interface RuleInput {
  body: string;
  discipline: string;
  pinned: boolean;
}

export async function addClientRule(clientId: string, input: RuleInput): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx, gate } = gated;
  const body = text(input.body, 500);
  if (!body) return { ok: false, error: "Write the rule first." };
  const discipline = isRuleAudience(input.discipline) ? input.discipline : "everyone";
  const { count } = await ctx.admin.from("client_rules").select("id", { count: "exact", head: true }).eq("client_id", clientId).is("archived_at", null);
  if ((count ?? 0) >= 200) return { ok: false, error: "That's 200 rules. Remove some old ones first." };
  const { data: rule, error } = await ctx.admin
    .from("client_rules")
    .insert({ organization_id: ctx.orgId, client_id: clientId, body, discipline, pinned: Boolean(input.pinned), created_by: ctx.me.id, position: Date.now() / 1000 })
    .select("id")
    .single();
  if (error || !rule) return { ok: false, error: "Couldn't save the rule." };
  if (input.pinned) await bumpBriefing(ctx, clientId);
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "rule.added", actor: actor(ctx), entity: { type: "client_rule", id: rule.id }, data: { body, discipline, pinned: Boolean(input.pinned) } });
  const recipients = await crewIds(ctx, clientId, discipline, [ctx.me.id]);
  await notifyPeople(ctx, {
    recipientIds: recipients,
    type: "client_rule",
    entityType: "client_profile",
    clientId,
    title: `New ${discipline === "everyone" ? "" : `${DISCIPLINE_LABEL[discipline]} `}rule on ${gate.name}`,
    body,
  });
  revalidateClient(clientId);
  return { ok: true, id: rule.id };
}

export async function updateClientRule(clientId: string, ruleId: string, input: RuleInput, openedAt: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(ruleId)) return { ok: false, error: "Rule not found." };
  const { data: before } = await ctx.admin.from("client_rules").select("body, discipline, pinned, updated_at").eq("id", ruleId).eq("client_id", clientId).is("archived_at", null).maybeSingle();
  if (!before) return { ok: false, error: "Rule not found." };
  if (openedAt && before.updated_at !== openedAt) return { ok: false, error: staleMessage("rule") };
  const body = text(input.body, 500);
  if (!body) return { ok: false, error: "The rule can't be empty." };
  const after = { body, discipline: isRuleAudience(input.discipline) ? input.discipline : "everyone", pinned: Boolean(input.pinned) };
  const { data: saved, error } = await ctx.admin
    .from("client_rules")
    .update({ ...after, updated_at: new Date().toISOString() })
    .eq("id", ruleId)
    .eq("updated_at", before.updated_at)
    .select("id");
  if (error) return { ok: false, error: "Couldn't save the rule." };
  if (!saved?.length) return { ok: false, error: staleMessage("rule") };
  if (before.pinned || after.pinned) await bumpBriefing(ctx, clientId);
  const changes = diffFields(before, after, { body: "Rule", discipline: "For", pinned: "Pinned" });
  if (changes.length) await recordClientEvent({ orgId: ctx.orgId, clientId, type: "rule.edited", actor: actor(ctx), entity: { type: "client_rule", id: ruleId }, data: { body, changes } });
  revalidateClient(clientId);
  return { ok: true };
}

export async function removeClientRule(clientId: string, ruleId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(ruleId)) return { ok: false, error: "Rule not found." };
  const { data: rule } = await ctx.admin
    .from("client_rules")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", ruleId)
    .eq("client_id", clientId)
    .is("archived_at", null)
    .select("body, pinned")
    .maybeSingle();
  if (!rule) return { ok: false, error: "Rule not found." };
  if (rule.pinned) await bumpBriefing(ctx, clientId);
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "rule.removed", actor: actor(ctx), entity: { type: "client_rule", id: ruleId }, data: { body: rule.body } });
  revalidateClient(clientId);
  return { ok: true };
}

/** Undo of a removal. */
export async function restoreClientRule(clientId: string, ruleId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(ruleId)) return { ok: false, error: "Rule not found." };
  const { error } = await ctx.admin.from("client_rules").update({ archived_at: null }).eq("id", ruleId).eq("client_id", clientId);
  if (error) return { ok: false, error: "Couldn't restore the rule." };
  revalidateClient(clientId);
  return { ok: true };
}

/* ---------------- contacts ---------------- */

export interface ContactInput {
  name: string;
  role: string;
  email: string;
  phone: string;
  preferredChannel: string;
  approves: string[];
  notes: string;
  isPrimary: boolean;
}

const CHANNELS: ReadonlySet<string> = new Set(["email", "whatsapp", "phone", "other"]);
const APPROVALS: ReadonlySet<string> = new Set(CONTACT_APPROVALS.map((a) => a.key));

function cleanContact(input: ContactInput) {
  const email = optional(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email doesn't look right." } as const;
  return {
    row: {
      name: text(input.name, 120),
      role: optional(input.role, 120),
      email,
      phone: optional(input.phone, 60),
      preferred_channel: CHANNELS.has(input.preferredChannel) ? (input.preferredChannel as ContactChannel) : null,
      approves: [...new Set((Array.isArray(input.approves) ? input.approves : []).filter((a) => APPROVALS.has(a)))] as ContactApproval[],
      notes: optional(input.notes, 1000),
      is_primary: Boolean(input.isPrimary),
    },
  } as const;
}

const CONTACT_LABELS = { name: "Name", role: "Role", email: "Email", phone: "Phone", preferred_channel: "Reach by", approves: "Approves", notes: "Notes", is_primary: "Main contact" };

/**
 * The client's own contact fields (shown in lists, printed on invoices)
 * follow the main contact.
 */
async function syncPrimary(admin: ReturnType<typeof createAdminClient>, clientId: string) {
  const { data: primary } = await admin.from("client_contacts").select("name, email, phone").eq("client_id", clientId).eq("is_primary", true).maybeSingle();
  if (!primary) return;
  await admin.from("clients").update({ contact_name: primary.name, email: primary.email, phone: primary.phone, updated_at: new Date().toISOString() }).eq("id", clientId);
}

export async function saveClientContact(clientId: string, contactId: string | null, input: ContactInput, openedAt: string | null): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const cleaned = cleanContact(input);
  if ("error" in cleaned) return { ok: false, error: cleaned.error as string };
  if (!cleaned.row.name) return { ok: false, error: "Add the person's name." };
  const now = new Date().toISOString();

  // One main contact: making this one main clears the others first.
  if (cleaned.row.is_primary) {
    let clear = ctx.admin.from("client_contacts").update({ is_primary: false, updated_at: now }).eq("client_id", clientId).eq("is_primary", true);
    if (contactId) clear = clear.neq("id", contactId);
    await clear;
  }

  if (contactId) {
    if (!UUID.test(contactId)) return { ok: false, error: "Contact not found." };
    const { data: before } = await ctx.admin.from("client_contacts").select("name, role, email, phone, preferred_channel, approves, notes, is_primary, updated_at").eq("id", contactId).eq("client_id", clientId).maybeSingle();
    if (!before) return { ok: false, error: "Contact not found." };
    if (openedAt && before.updated_at !== openedAt && !cleaned.row.is_primary) return { ok: false, error: staleMessage("contact") };
    const { error } = await ctx.admin.from("client_contacts").update({ ...cleaned.row, updated_at: now }).eq("id", contactId);
    if (error) return { ok: false, error: "Couldn't save the contact." };
    const changes = diffFields(before, cleaned.row, CONTACT_LABELS);
    if (changes.length) await recordClientEvent({ orgId: ctx.orgId, clientId, type: "contact.edited", actor: actor(ctx), entity: { type: "client_contact", id: contactId }, data: { name: cleaned.row.name, changes } });
    await syncPrimary(ctx.admin, clientId);
    revalidateClient(clientId);
    return { ok: true, id: contactId };
  }

  const { count } = await ctx.admin.from("client_contacts").select("id", { count: "exact", head: true }).eq("client_id", clientId);
  if ((count ?? 0) >= 100) return { ok: false, error: "That's 100 contacts, the most one client keeps." };
  // The first contact is the main one.
  const row = { ...cleaned.row, is_primary: cleaned.row.is_primary || (count ?? 0) === 0 };
  const { data: created, error } = await ctx.admin
    .from("client_contacts")
    .insert({ organization_id: ctx.orgId, client_id: clientId, ...row, position: Date.now() / 1000 })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "Couldn't add the contact." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "contact.added", actor: actor(ctx), entity: { type: "client_contact", id: created.id }, data: { name: row.name, role: row.role } });
  await syncPrimary(ctx.admin, clientId);
  revalidateClient(clientId);
  return { ok: true, id: created.id };
}

export async function removeClientContact(clientId: string, contactId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(contactId)) return { ok: false, error: "Contact not found." };
  const { data: removed } = await ctx.admin.from("client_contacts").delete().eq("id", contactId).eq("client_id", clientId).select("name, is_primary").maybeSingle();
  if (!removed) return { ok: false, error: "Contact not found." };
  if (removed.is_primary) {
    // The next one in the list becomes the main contact.
    const { data: next } = await ctx.admin.from("client_contacts").select("id").eq("client_id", clientId).order("position").limit(1).maybeSingle();
    if (next) {
      await ctx.admin.from("client_contacts").update({ is_primary: true }).eq("id", next.id);
      await syncPrimary(ctx.admin, clientId);
    }
  }
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "contact.removed", actor: actor(ctx), data: { name: removed.name } });
  revalidateClient(clientId);
  return { ok: true };
}

/* ---------------- channels ---------------- */

export interface ChannelInput {
  platform: string;
  handle: string;
  url: string;
  cadence: string;
  notes: string;
  vaultEntryId: string | null;
}

const PLATFORMS: ReadonlySet<string> = new Set(CHANNEL_PLATFORMS.map((p) => p.key));

function cleanUrl(value: string): string | null | "bad" {
  const raw = optional(value, 500);
  if (!raw) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "bad";
  } catch {
    return "bad";
  }
}

const CHANNEL_LABELS = { platform: "Platform", handle: "Handle", url: "Link", cadence: "Posting", notes: "Notes" };

export async function saveClientChannel(clientId: string, channelId: string | null, input: ChannelInput, openedAt: string | null): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx, gate } = gated;
  if (!PLATFORMS.has(input.platform)) return { ok: false, error: "Pick a platform." };
  const url = cleanUrl(input.url);
  if (url === "bad") return { ok: false, error: "That link doesn't look right." };
  const handle = optional(input.handle, 120);
  if (!url && !handle) return { ok: false, error: "Add the handle or the link." };
  const row: Record<string, unknown> = {
    platform: input.platform as ChannelPlatform,
    handle,
    url,
    cadence: optional(input.cadence, 120),
    notes: optional(input.notes, 1000),
  };
  // The login is linked by people who may open the vault, and only one of this client's.
  if (gate.vault) {
    if (input.vaultEntryId) {
      if (!UUID.test(input.vaultEntryId)) return { ok: false, error: "Pick a login from this client's vault." };
      const { data: entry } = await ctx.admin.from("client_vault").select("id").eq("id", input.vaultEntryId).eq("client_id", clientId).maybeSingle();
      if (!entry) return { ok: false, error: "Pick a login from this client's vault." };
    }
    row.vault_entry_id = input.vaultEntryId || null;
  }
  const now = new Date().toISOString();
  if (channelId) {
    if (!UUID.test(channelId)) return { ok: false, error: "Channel not found." };
    const { data: before } = await ctx.admin.from("client_channels").select("platform, handle, url, cadence, notes, updated_at").eq("id", channelId).eq("client_id", clientId).maybeSingle();
    if (!before) return { ok: false, error: "Channel not found." };
    if (openedAt && before.updated_at !== openedAt) return { ok: false, error: staleMessage("channel") };
    const { error } = await ctx.admin.from("client_channels").update({ ...row, updated_at: now }).eq("id", channelId);
    if (error) return { ok: false, error: "Couldn't save the channel." };
    const changes = diffFields(before, row, CHANNEL_LABELS);
    if (changes.length) await recordClientEvent({ orgId: ctx.orgId, clientId, type: "channel.edited", actor: actor(ctx), entity: { type: "client_channel", id: channelId }, data: { platform: row.platform, handle, changes } });
    revalidateClient(clientId);
    return { ok: true, id: channelId };
  }
  const { count } = await ctx.admin.from("client_channels").select("id", { count: "exact", head: true }).eq("client_id", clientId);
  if ((count ?? 0) >= 100) return { ok: false, error: "That's 100 channels, the most one client keeps." };
  const { data: created, error } = await ctx.admin
    .from("client_channels")
    .insert({ organization_id: ctx.orgId, client_id: clientId, ...row, position: Date.now() / 1000 })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "Couldn't add the channel." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "channel.added", actor: actor(ctx), entity: { type: "client_channel", id: created.id }, data: { platform: row.platform, handle, url } });
  revalidateClient(clientId);
  return { ok: true, id: created.id };
}

export async function removeClientChannel(clientId: string, channelId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(channelId)) return { ok: false, error: "Channel not found." };
  const { data: removed } = await ctx.admin.from("client_channels").delete().eq("id", channelId).eq("client_id", clientId).select("platform, handle").maybeSingle();
  if (!removed) return { ok: false, error: "Channel not found." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "channel.removed", actor: actor(ctx), data: { platform: removed.platform, handle: removed.handle } });
  revalidateClient(clientId);
  return { ok: true };
}
