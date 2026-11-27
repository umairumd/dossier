import { createAdminClient } from "@/lib/supabase/admin";
import { listFilesFor } from "@/lib/storage/files";
import type { ClientContext, ClientGate } from "@/lib/clients/access";
import { CLIENT_EVENT_TYPES, type ClientEventKind, type ClientEventType } from "@/lib/clients/events";
import type { NoteKind, TimelineEvent, TimelineFilter, TimelinePage, TimelinePerson } from "@/lib/clients/model";

// Reading a client's timeline, a page at a time (newest first). The caller
// has gated the client; sensitive rows are dropped here for people without
// the vault switch, system rows unless asked for.

type AdminClient = ReturnType<typeof createAdminClient>;

const PAGE = 30;
const KINDS: ReadonlySet<ClientEventKind> = new Set(["note", "work", "money", "docs", "brand", "crew", "client", "system"]);

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(`${createdAt}|${id}`).toString("base64url");
}

function decodeCursor(cursor: string | null | undefined): { createdAt: string; id: string } | null {
  if (!cursor) return null;
  try {
    const [createdAt, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
    if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})?$/.test(createdAt) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/** Midnight of a date in a time zone, as a UTC instant. */
export function zonedMidnightUtc(date: string, timeZone: string): string {
  const guess = new Date(`${date}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(guess);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asLocal = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(guess.getTime() - (asLocal - guess.getTime())).toISOString();
}

export async function loadPeople(admin: AdminClient, ids: (string | null | undefined)[]): Promise<Map<string, TimelinePerson>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map();
  const { data } = await admin.from("profiles").select("id, full_name, avatar").in("id", unique);
  return new Map((data ?? []).map((row) => [row.id as string, { id: row.id as string, name: (row.full_name as string) ?? "Someone", avatar: row.avatar ?? null }]));
}

interface EventRow {
  id: string;
  type: string;
  kind: ClientEventKind;
  importance: TimelineEvent["importance"];
  actor_id: string | null;
  actor_name: string | null;
  entity_type: string | null;
  entity_id: string | null;
  data: Record<string, unknown> | null;
  created_at: string;
}

export async function loadTimeline(
  ctx: ClientContext,
  gate: ClientGate,
  input: { filter?: TimelineFilter; cursor?: string | null; limit?: number; timeZone: string },
): Promise<TimelinePage> {
  const limit = Math.min(Math.max(input.limit ?? PAGE, 1), 100);
  const filter = input.filter ?? {};
  let query = ctx.admin
    .from("client_events")
    .select("id, type, kind, importance, actor_id, actor_name, entity_type, entity_id, data, created_at")
    .eq("client_id", gate.id)
    .eq("organization_id", ctx.orgId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (!gate.vault) query = query.eq("sensitive", false);
  // Money (invoice amounts) only for people who bill the client.
  if (!gate.invoices) query = query.neq("kind", "money");
  const kinds = (filter.kinds ?? []).filter((k) => KINDS.has(k));
  if (kinds.length > 0) query = query.in("kind", kinds);
  else query = query.neq("kind", "system").neq("importance", "system");
  if (filter.milestonesOnly) query = query.eq("importance", "milestone");
  if (filter.actorId && /^[0-9a-f-]{36}$/i.test(filter.actorId)) query = query.eq("actor_id", filter.actorId);
  if (filter.from && /^\d{4}-\d{2}-\d{2}$/.test(filter.from)) query = query.gte("created_at", zonedMidnightUtc(filter.from, input.timeZone));
  if (filter.to && /^\d{4}-\d{2}-\d{2}$/.test(filter.to)) {
    const next = new Date(`${filter.to}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    query = query.lt("created_at", zonedMidnightUtc(next.toISOString().slice(0, 10), input.timeZone));
  }
  const cursor = decodeCursor(input.cursor);
  if (cursor) query = query.or(`created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`);

  const { data, error } = await query;
  if (error) {
    console.error("[client-timeline] Could not load:", error.message);
    return { events: [], cursor: null };
  }
  const rows = ((data ?? []) as EventRow[]).filter((row) => row.type in CLIENT_EVENT_TYPES);
  const more = rows.length > limit;
  const page = rows.slice(0, limit);

  // Notes behind note.posted rows: their text, files, mentions and rule.
  const noteIds = page.filter((r) => r.type === "note.posted" && r.entity_id).map((r) => r.entity_id as string);
  const [{ data: notes }, files, { data: rules }] = await Promise.all([
    noteIds.length
      ? ctx.admin.from("client_notes").select("id, kind, body, pinned, mentions, edited_at").in("id", noteIds).is("deleted_at", null)
      : Promise.resolve({ data: [] as { id: string; kind: NoteKind; body: string; pinned: boolean; mentions: string[] | null; edited_at: string | null }[] }),
    noteIds.length ? listFilesFor(ctx.admin, "client_note", noteIds) : Promise.resolve(new Map()),
    noteIds.length
      ? ctx.admin.from("client_rules").select("id, source_note_id").in("source_note_id", noteIds).is("archived_at", null)
      : Promise.resolve({ data: [] as { id: string; source_note_id: string }[] }),
  ]);
  const people = await loadPeople(ctx.admin, [
    ...page.map((r) => r.actor_id),
    ...(notes ?? []).flatMap((n) => (n.mentions as string[] | null) ?? []),
  ]);
  const noteById = new Map((notes ?? []).map((n) => [n.id as string, n]));
  const ruleByNote = new Map((rules ?? []).map((r) => [r.source_note_id as string, r.id as string]));

  const events: TimelineEvent[] = [];
  for (const row of page) {
    let note: TimelineEvent["note"] = null;
    if (row.type === "note.posted") {
      const n = row.entity_id ? noteById.get(row.entity_id) : undefined;
      if (!n) continue; // deleted
      note = {
        id: n.id as string,
        kind: n.kind as NoteKind,
        body: n.body as string,
        pinned: Boolean(n.pinned),
        mentions: ((n.mentions as string[] | null) ?? []).map((id) => people.get(id)).filter((p): p is TimelinePerson => Boolean(p)),
        files: ((files.get(n.id as string) ?? []) as { id: string; name: string; contentType: string }[]).map((f) => ({ id: f.id, name: f.name, contentType: f.contentType })),
        editedAt: (n.edited_at as string | null) ?? null,
        ruleId: ruleByNote.get(n.id as string) ?? null,
      };
    }
    events.push({
      id: row.id,
      type: row.type as ClientEventType,
      kind: row.kind,
      importance: row.importance,
      actor: row.actor_id ? (people.get(row.actor_id) ?? null) : null,
      actorName: row.actor_name,
      entityType: row.entity_type,
      entityId: row.entity_id,
      data: row.data ?? {},
      createdAt: row.created_at,
      note,
    });
  }
  const last = page[page.length - 1];
  return { events, cursor: more && last ? encodeCursor(last.created_at, last.id) : null };
}

/** The people on a client's timeline, for the "Person" filter: everyone who acted on it. */
export async function loadTimelineActors(ctx: ClientContext, clientId: string): Promise<TimelinePerson[]> {
  const { data } = await ctx.admin
    .from("client_events")
    .select("actor_id")
    .eq("client_id", clientId)
    .not("actor_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(500);
  const people = await loadPeople(ctx.admin, (data ?? []).map((r) => r.actor_id as string));
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}
