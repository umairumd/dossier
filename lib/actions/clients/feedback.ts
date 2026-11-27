"use server";

import { logClientActivity } from "@/lib/clients/client-activity";
import { revalidatePath } from "next/cache";
import { clientContext, gateClient } from "@/lib/clients/access";
import type { FeedbackQuestion, HealthStatus } from "@/lib/clients/types";
import { DEFAULT_FEEDBACK_QUESTIONS } from "@/lib/supabase/queries/clients/clients";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Owners and admins define the questions once for the whole organization. */
export async function saveFeedbackQuestions(questions: FeedbackQuestion[]): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx || !ctx.leader) return { ok: false, error: "Only owners and admins can change the feedback questions." };
  const cleaned = (Array.isArray(questions) ? questions : [])
    .map((q) => ({
      id: String(q.id ?? "").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 40),
      label: String(q.label ?? "").trim().slice(0, 120),
      kind: q.kind === "text" ? "text" : "score",
    }))
    .filter((q) => q.id && q.label)
    .slice(0, 20);
  const { error } = await ctx.admin
    .from("client_feedback_templates")
    .upsert({ organization_id: ctx.orgId, questions: cleaned, updated_by: ctx.me.id, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: "Couldn't save the questions." };
  revalidatePath("/clients", "layout");
  return { ok: true };
}

/**
 * Health from the last five entries: the average score across every score
 * question (1–5), as a percentage. 70+ healthy, 45+ watch, below at risk.
 */
function healthFrom(entries: { scores: Record<string, unknown> }[], questions: FeedbackQuestion[]): { score: number; status: HealthStatus } | null {
  const scoreIds = new Set(questions.filter((q) => q.kind === "score").map((q) => q.id));
  const values: number[] = [];
  for (const entry of entries.slice(0, 5)) {
    for (const [key, value] of Object.entries(entry.scores ?? {})) {
      if (scoreIds.has(key) && typeof value === "number" && value >= 1 && value <= 5) values.push(value);
    }
  }
  if (values.length === 0) return null;
  const score = Math.round(((values.reduce((a, b) => a + b, 0) / values.length - 1) / 4) * 100);
  return { score, status: score >= 70 ? "healthy" : score >= 45 ? "watch" : "at_risk" };
}

export async function addFeedback(clientId: string, input: { entryDate: string; scores: Record<string, number | string>; notes: string }): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const { data: template } = await ctx.admin.from("client_feedback_templates").select("questions").eq("organization_id", ctx.orgId).maybeSingle();
  const questions = ((template?.questions as FeedbackQuestion[] | null) ?? []).length ? (template!.questions as FeedbackQuestion[]) : DEFAULT_FEEDBACK_QUESTIONS;
  const scores: Record<string, number | string> = {};
  for (const question of questions) {
    const value = input.scores?.[question.id];
    if (question.kind === "score") {
      const n = Number(value);
      if (Number.isInteger(n) && n >= 1 && n <= 5) scores[question.id] = n;
    } else if (typeof value === "string" && value.trim()) {
      scores[question.id] = value.trim().slice(0, 2000);
    }
  }
  const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(input.entryDate) ? input.entryDate : new Date().toISOString().slice(0, 10);
  const { error } = await ctx.admin.from("client_feedback").insert({
    organization_id: ctx.orgId,
    client_id: clientId,
    entry_date: entryDate,
    scores,
    notes: typeof input.notes === "string" && input.notes.trim() ? input.notes.trim().slice(0, 5000) : null,
    author_id: ctx.me.id,
  });
  if (error) return { ok: false, error: "Couldn't save the feedback." };

  const { data: recent } = await ctx.admin.from("client_feedback").select("scores").eq("client_id", clientId).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(5);
  const health = healthFrom((recent ?? []) as { scores: Record<string, unknown> }[], questions);
  await ctx.admin
    .from("clients")
    .update({ health_score: health?.score ?? null, health_status: health?.status ?? null, health_updated_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", clientId);
  await logClientActivity({ orgId: ctx.orgId, eventType: "client_feedback_added", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: clientId, entityName: gate.name, metadata: { health: health?.status ?? null } });
  revalidatePath(`/clients/${clientId}`, "layout");
  revalidatePath("/clients");
  return { ok: true };
}

export async function deleteFeedback(clientId: string, entryId: string): Promise<Result> {
  const ctx = await clientContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const gate = await gateClient(ctx, clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const { data: entry } = await ctx.admin.from("client_feedback").select("author_id").eq("id", entryId).eq("client_id", clientId).maybeSingle();
  if (!entry) return { ok: false, error: "Entry not found." };
  if (!ctx.leader && entry.author_id !== ctx.me.id) return { ok: false, error: "You can only delete your own entries." };
  await ctx.admin.from("client_feedback").delete().eq("id", entryId);
  revalidatePath(`/clients/${clientId}`, "layout");
  return { ok: true };
}
