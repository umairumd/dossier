import { revalidatePath } from "next/cache";
import { notifyGrouped } from "@/lib/notifications/grouped";
import type { NotificationType } from "@/types/notification";
import { clientContext, gateClient, whoHearsAboutClients, type ClientContext, type ClientGate } from "./access";
import type { RuleAudience } from "./disciplines";

// Shared steps of the client server actions. Server only; not a
// "use server" file, so nothing here can be called from the browser.

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
export const optional = (value: unknown, max: number): string | null => text(value, max) || null;

/** Who is asking and the client, if they may see it. */
export async function gateFor(clientId: string): Promise<{ ctx: ClientContext; gate: ClientGate } | { error: string }> {
  const ctx = await clientContext();
  if (!ctx) return { error: "Not allowed." };
  if (typeof clientId !== "string" || !UUID.test(clientId)) return { error: "Client not found." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { error: "Client not found." };
  return { ctx, gate };
}

export const actor = (ctx: ClientContext) => ({ id: ctx.me.id, name: ctx.me.full_name ?? null });

/** Refreshes every view of one client. */
export function revalidateClient(clientId: string) {
  revalidatePath(`/clients/${clientId}`, "layout");
  revalidatePath("/clients");
}

/** The brand kit or a pinned rule changed: crew members are asked to read the briefing again. */
export async function bumpBriefing(ctx: ClientContext, clientId: string) {
  await ctx.admin.from("clients").update({ briefing_updated_at: new Date().toISOString() }).eq("id", clientId);
}

/**
 * A row changed since it was opened? Each edit sends the updated_at it
 * was opened with; a different value means someone else saved in between.
 */
export function staleMessage(what: string): string {
  return `Someone else changed this ${what} since you opened it. Reload to see their version, then make your change again.`;
}

/** Crew members (optionally only those with a discipline), minus some people. */
export async function crewIds(ctx: ClientContext, clientId: string, audience: RuleAudience | "all", exclude: string[] = []): Promise<string[]> {
  let query = ctx.admin.from("client_managers").select("profile_id, discipline").eq("client_id", clientId);
  if (audience !== "all" && audience !== "everyone") query = query.eq("discipline", audience);
  const { data } = await query;
  const skip = new Set(exclude);
  return [...new Set((data ?? []).map((r) => r.profile_id as string))].filter((id) => !skip.has(id));
}

export async function notifyPeople(
  ctx: ClientContext,
  input: { recipientIds: string[]; type: NotificationType; entityType: string; clientId: string; title: string; body: string | null },
) {
  const ids = await whoHearsAboutClients(ctx.admin, [...new Set(input.recipientIds)].filter((id) => id !== ctx.me.id));
  if (ids.length === 0) return;
  await notifyGrouped(ctx.admin, {
    orgId: ctx.orgId,
    recipientIds: ids,
    type: input.type,
    entityType: input.entityType,
    entityId: input.clientId,
    title: (count) => (count > 1 ? `${input.title} (+${count - 1} more)` : input.title),
    body: () => input.body,
  });
}
