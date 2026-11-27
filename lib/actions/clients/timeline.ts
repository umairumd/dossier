"use server";

import { revalidatePath } from "next/cache";
import { actor, gateFor, notifyPeople, crewIds, revalidateClient, text, UUID, bumpBriefing, type ActionResult } from "@/lib/clients/action-helpers";
import { isRuleAudience } from "@/lib/clients/disciplines";
import { recordClientEvent } from "@/lib/clients/events";
import { NOTE_KINDS, type NoteKind, type TimelineFilter, type TimelinePage } from "@/lib/clients/model";
import { attachFiles, deleteFilesFor } from "@/lib/storage/files";
import { getClientAudience } from "@/lib/supabase/queries/clients/knowledge";
import { loadTimeline } from "@/lib/supabase/queries/clients/timeline";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";

const KINDS = new Set(NOTE_KINDS.map((k) => k.key));
const kindLabel = (kind: NoteKind) => NOTE_KINDS.find((k) => k.key === kind)?.label ?? "Update";

/** A page of the timeline, for filters and "Load older". */
export async function fetchClientTimeline(clientId: string, filter: TimelineFilter, cursor: string | null): Promise<TimelinePage> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { events: [], cursor: null };
  const settings = await getOrganizationSettings();
  return loadTimeline(gated.ctx, gated.gate, { filter, cursor, timeZone: settings.timezone });
}

export interface NoteInput {
  kind: NoteKind;
  body: string;
  mentionIds: string[];
  fileIds: string[];
  /** Also tell everyone on the crew. */
  notifyCrew: boolean;
}

/** Posts an update on the client's timeline. @mentioned people (who can see the client) are notified. */
export async function postClientNote(clientId: string, input: NoteInput): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx, gate } = gated;
  const body = text(input.body, 5000);
  if (!body) return { ok: false, error: "Write something first." };
  const kind: NoteKind = KINDS.has(input.kind) ? input.kind : "general";

  // Only people who can see the client can be mentioned.
  const audience = new Set((await getClientAudience(clientId)).map((p) => p.id));
  const mentions = [...new Set((Array.isArray(input.mentionIds) ? input.mentionIds : []).filter((id) => typeof id === "string" && audience.has(id)))].slice(0, 20);

  const { data: note, error } = await ctx.admin
    .from("client_notes")
    .insert({ organization_id: ctx.orgId, client_id: clientId, author_id: ctx.me.id, kind, body, mentions })
    .select("id")
    .single();
  if (error || !note) return { ok: false, error: "Couldn't post the update." };

  const fileIds = (Array.isArray(input.fileIds) ? input.fileIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 10);
  if (fileIds.length) await attachFiles(ctx.admin, { fileIds, ownerType: "client_note", ownerId: note.id, uploadedBy: ctx.me.id, organizationId: ctx.orgId });

  await recordClientEvent({
    orgId: ctx.orgId,
    clientId,
    type: "note.posted",
    actor: actor(ctx),
    entity: { type: "client_note", id: note.id },
    data: { kind, excerpt: body.slice(0, 140), files: fileIds.length },
    importance: kind === "scope" ? "milestone" : undefined,
  });

  const excerpt = body.length > 120 ? `${body.slice(0, 117)}…` : body;
  if (mentions.length) {
    await notifyPeople(ctx, { recipientIds: mentions, type: "client_mention", entityType: "client_activity", clientId, title: `${ctx.me.full_name} mentioned you on ${gate.name}`, body: excerpt });
  }
  if (input.notifyCrew) {
    const crew = await crewIds(ctx, clientId, "all", [...mentions, ctx.me.id]);
    await notifyPeople(ctx, { recipientIds: crew, type: "client_mention", entityType: "client_activity", clientId, title: `${kindLabel(kind)} on ${gate.name} from ${ctx.me.full_name}`, body: excerpt });
  }
  revalidateClient(clientId);
  return { ok: true, id: note.id };
}

async function loadNote(clientId: string, noteId: string) {
  const gated = await gateFor(clientId);
  if ("error" in gated) return gated;
  if (!UUID.test(noteId)) return { error: "Update not found." };
  const { data: note } = await gated.ctx.admin
    .from("client_notes")
    .select("id, author_id, body, kind, pinned, client_id")
    .eq("id", noteId)
    .eq("client_id", clientId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!note) return { error: "Update not found." };
  return { ...gated, note };
}

/** The author edits their own update; owners and admins any. */
export async function editClientNote(clientId: string, noteId: string, body: string): Promise<ActionResult> {
  const loaded = await loadNote(clientId, noteId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx, note } = loaded;
  if (note.author_id !== ctx.me.id && !ctx.leader) return { ok: false, error: "Only the author can edit this update." };
  const clean = text(body, 5000);
  if (!clean) return { ok: false, error: "The update can't be empty." };
  const { error } = await ctx.admin.from("client_notes").update({ body: clean, edited_at: new Date().toISOString() }).eq("id", noteId);
  if (error) return { ok: false, error: "Couldn't save the update." };
  revalidateClient(clientId);
  return { ok: true };
}

/** Removes an update from the timeline (kept in the database, hidden). */
export async function deleteClientNote(clientId: string, noteId: string): Promise<ActionResult> {
  const loaded = await loadNote(clientId, noteId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx, note } = loaded;
  if (note.author_id !== ctx.me.id && !ctx.leader) return { ok: false, error: "Only the author can delete this update." };
  const { error } = await ctx.admin.from("client_notes").update({ deleted_at: new Date().toISOString() }).eq("id", noteId);
  if (error) return { ok: false, error: "Couldn't delete the update." };
  await deleteFilesFor(ctx.admin, "client_note", [noteId]);
  revalidateClient(clientId);
  return { ok: true };
}

/** Pins an update to the top of the Overview, or unpins it. */
export async function pinClientNote(clientId: string, noteId: string, pinned: boolean): Promise<ActionResult> {
  const loaded = await loadNote(clientId, noteId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx } = loaded;
  const { error } = await ctx.admin.from("client_notes").update({ pinned: Boolean(pinned) }).eq("id", noteId);
  if (error) return { ok: false, error: "Couldn't pin the update." };
  revalidateClient(clientId);
  return { ok: true };
}

/** "Save as a rule": a line of an update becomes a rule for a discipline. */
export async function saveNoteAsRule(clientId: string, noteId: string, input: { body: string; discipline: string; pinned: boolean }): Promise<ActionResult<{ id: string }>> {
  const loaded = await loadNote(clientId, noteId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx, gate } = loaded;
  const body = text(input.body, 500) || text(loaded.note.body, 500);
  if (!body) return { ok: false, error: "Write the rule first." };
  const discipline = isRuleAudience(input.discipline) ? input.discipline : "everyone";
  const { data: rule, error } = await ctx.admin
    .from("client_rules")
    .insert({ organization_id: ctx.orgId, client_id: clientId, body, discipline, pinned: Boolean(input.pinned), source_note_id: noteId, created_by: ctx.me.id, position: Date.now() / 1000 })
    .select("id")
    .single();
  if (error || !rule) return { ok: false, error: "Couldn't save the rule." };
  if (input.pinned) await bumpBriefing(ctx, clientId);
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "rule.added", actor: actor(ctx), entity: { type: "client_rule", id: rule.id }, data: { body, discipline, pinned: Boolean(input.pinned), fromNote: true } });
  const recipients = await crewIds(ctx, clientId, discipline, [ctx.me.id]);
  await notifyPeople(ctx, { recipientIds: recipients, type: "client_rule", entityType: "client_profile", clientId, title: `New rule on ${gate.name}`, body });
  revalidateClient(clientId);
  revalidatePath(`/clients/${clientId}/profile`);
  return { ok: true, id: rule.id };
}

/** "I've read it": the person confirms they read the latest briefing. */
export async function markBriefingRead(clientId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const { error } = await ctx.admin
    .from("client_briefing_reads")
    .upsert({ client_id: clientId, profile_id: ctx.me.id, read_at: new Date().toISOString() }, { onConflict: "client_id,profile_id" });
  if (error) return { ok: false, error: "Couldn't save that." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "briefing.read", actor: actor(ctx) });
  revalidateClient(clientId);
  return { ok: true };
}
