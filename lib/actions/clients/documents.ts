"use server";

import { cleanBrand } from "@/lib/clients/brand";
import { recordClientEvent } from "@/lib/clients/events";

import { logClientActivity } from "@/lib/clients/client-activity";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { canSeeSensitive, clientContext, gateClient } from "@/lib/clients/access";
import { isCurrency, round2 } from "@/lib/clients/money";
import { sectionsAsText } from "@/lib/clients/sections";
import type { DocumentBlock, DocumentKind, DocumentStatus } from "@/lib/clients/types";
import { readBlocks } from "@/lib/supabase/queries/clients/documents";
import { isAiConfigured, isQuotaError, runModel } from "@/lib/ai/cloudflare";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { sendMail } from "@/lib/email/mailer";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const KIND_LABEL: Record<DocumentKind, string> = { proposal: "Proposal", agreement: "Agreement" };

async function documentsContext() {
  const ctx = await clientContext();
  if (!ctx || !ctx.documents) return null;
  return ctx;
}

async function loadDocument(ctx: NonNullable<Awaited<ReturnType<typeof documentsContext>>>, documentId: string) {
  const { data } = await ctx.admin
    .from("client_documents")
    .select("id, client_id, kind, title, status, blocks, version, public_token, send_count, clients(name, contact_name, email, currency)")
    .eq("id", documentId)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (!data) return null;
  const gate = await gateClient(ctx, data.client_id);
  if (!gate) return null;
  const client = data.clients as unknown as { name: string; contact_name: string | null; email: string | null; currency: string } | null;
  return { row: data, gate, client };
}

function cleanBlocks(input: unknown): DocumentBlock[] {
  const blocks = readBlocks(input);
  return blocks
    .map((block) => {
      switch (block.type) {
        case "heading":
        case "paragraph":
          return { ...block, text: block.text.trim().slice(0, block.type === "heading" ? 160 : 6000) };
        case "list":
          return { ...block, items: block.items.map((i) => i.trim().slice(0, 1000)).filter(Boolean).slice(0, 40) };
        case "pricing":
          return {
            ...block,
            currency: isCurrency(block.currency) ? block.currency : "PKR",
            rows: block.rows.map((r) => ({ label: r.label.trim().slice(0, 200), amount: round2(Number.isFinite(r.amount) ? r.amount : 0) })).filter((r) => r.label).slice(0, 40),
            note: block.note?.trim().slice(0, 1000) || undefined,
          };
      }
    })
    .slice(0, 80);
}

export async function createDocument(input: { clientId: string; kind: DocumentKind; title: string }): Promise<Result<{ id: string }>> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Only people with documents access can create proposals and agreements." };
  const gate = await gateClient(ctx, input.clientId);
  if (!gate) return { ok: false, error: "Client not found." };
  const kind: DocumentKind = input.kind === "agreement" ? "agreement" : "proposal";
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 160) : "";
  if (!title) return { ok: false, error: "Give it a title." };
  const { data, error } = await ctx.admin
    .from("client_documents")
    .insert({ organization_id: ctx.orgId, client_id: input.clientId, kind, title, blocks: [], created_by: ctx.me.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't create the document." };
  await logClientActivity({ orgId: ctx.orgId, eventType: "document_created", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: input.clientId, entityName: gate.name, metadata: { documentId: data.id, kind: KIND_LABEL[kind], title } });
  revalidate(input.clientId, data.id);
  return { ok: true, id: data.id };
}

/** Saves the blocks and keeps the previous version. */
export async function saveDocument(documentId: string, input: { title: string; blocks: DocumentBlock[] }): Promise<Result<{ version: number }>> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const doc = await loadDocument(ctx, documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  if (doc.row.status !== "draft") return { ok: false, error: "Only drafts can be edited. Duplicate it to make changes." };
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 160) : "";
  if (!title) return { ok: false, error: "Give it a title." };
  const blocks = cleanBlocks(input.blocks);
  await ctx.admin.from("client_document_versions").insert({ document_id: documentId, version: doc.row.version, title: doc.row.title, blocks: doc.row.blocks, saved_by: ctx.me.id });
  const version = doc.row.version + 1;
  const { error } = await ctx.admin.from("client_documents").update({ title, blocks, version, updated_at: new Date().toISOString() }).eq("id", documentId);
  if (error) return { ok: false, error: "Couldn't save the document." };
  revalidate(doc.row.client_id, documentId);
  return { ok: true, version };
}

export async function setDocumentStatus(documentId: string, status: DocumentStatus): Promise<Result> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const doc = await loadDocument(ctx, documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  const allowed: Record<DocumentStatus, DocumentStatus[]> = {
    draft: ["sent", "archived"],
    sent: ["accepted", "declined", "archived", "draft"],
    accepted: ["sent", "archived"],
    declined: ["sent", "archived"],
    archived: ["draft"],
  };
  if (!allowed[doc.row.status as DocumentStatus].includes(status)) return { ok: false, error: `Can't move a ${doc.row.status} document to ${status}.` };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status, updated_at: now };
  if (status === "accepted") patch.accepted_at = now;
  if (status === "sent" || status === "draft") patch.accepted_at = null;
  if (status === "sent" && doc.row.status === "draft") patch.sent_at = now;
  const { error } = await ctx.admin.from("client_documents").update(patch).eq("id", documentId);
  if (error) return { ok: false, error: "Couldn't update the document." };
  if (status === "accepted") {
    await logClientActivity({ orgId: ctx.orgId, eventType: "document_accepted", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: doc.row.client_id, entityName: doc.gate.name, metadata: { documentId, kind: KIND_LABEL[doc.row.kind as DocumentKind], title: doc.row.title } });
  }
  if (status === "declined") {
    await recordClientEvent({ orgId: ctx.orgId, clientId: doc.row.client_id, type: "document.declined", actor: { id: ctx.me.id, name: ctx.me.full_name }, entity: { type: "document", id: documentId }, data: { kind: KIND_LABEL[doc.row.kind as DocumentKind], title: doc.row.title } });
  }
  revalidate(doc.row.client_id, documentId);
  return { ok: true };
}

export async function sendDocument(documentId: string, input: { email: string; message: string }): Promise<Result> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const doc = await loadDocument(ctx, documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  if (doc.row.status === "archived") return { ok: false, error: "This document is archived." };
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter the email to send it to." };
  const now = new Date().toISOString();
  const attempt = (Number(doc.row.send_count) || 0) + 1;
  await ctx.admin
    .from("client_documents")
    .update({ status: doc.row.status === "draft" ? "sent" : doc.row.status, sent_at: doc.row.status === "draft" ? now : undefined, send_count: attempt, updated_at: now })
    .eq("id", documentId);
  const kind = KIND_LABEL[doc.row.kind as DocumentKind];
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 2000) : "";
  after(() =>
    sendMail(
      "document",
      { email, name: doc.client?.contact_name ?? doc.client?.name ?? null },
      { kind, title: doc.row.title, link: `${getSiteUrl()}/d/${doc.row.public_token}`, message: message || null, documentId, attempt },
      { organizationId: ctx.orgId },
    ),
  );
  if (doc.row.status === "draft") {
    await logClientActivity({ orgId: ctx.orgId, eventType: "document_sent", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: doc.row.client_id, entityName: doc.gate.name, metadata: { documentId, kind, title: doc.row.title, to: email } });
  }
  revalidate(doc.row.client_id, documentId);
  return { ok: true };
}

/** A new draft from an existing document: the same kind (duplicate) or an agreement from a proposal (convert). */
export async function duplicateDocument(documentId: string, asKind?: DocumentKind): Promise<Result<{ id: string }>> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const doc = await loadDocument(ctx, documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  const kind: DocumentKind = asKind === "agreement" || asKind === "proposal" ? asKind : (doc.row.kind as DocumentKind);
  const converted = kind !== doc.row.kind;
  const title = converted ? doc.row.title.replace(/^proposal\b/i, "Agreement") : `${doc.row.title} (copy)`;
  const { data, error } = await ctx.admin
    .from("client_documents")
    .insert({ organization_id: ctx.orgId, client_id: doc.row.client_id, kind, title: title.slice(0, 160), blocks: doc.row.blocks, from_document_id: documentId, created_by: ctx.me.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't create the document." };
  await logClientActivity({ orgId: ctx.orgId, eventType: "document_created", actorId: ctx.me.id, actorName: ctx.me.full_name, entityType: "client", entityId: doc.row.client_id, entityName: doc.gate.name, metadata: { documentId: data.id, kind: KIND_LABEL[kind], title, from: doc.row.title } });
  revalidate(doc.row.client_id, data.id);
  return { ok: true, id: data.id };
}

export async function deleteDraftDocument(documentId: string): Promise<Result> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  const doc = await loadDocument(ctx, documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  if (doc.row.status !== "draft") return { ok: false, error: "Only drafts can be deleted; archive it instead." };
  await ctx.admin.from("client_documents").delete().eq("id", documentId);
  revalidate(doc.row.client_id, documentId);
  return { ok: true };
}

const DRAFT_SYSTEM = `You write client-facing proposals and service agreements for a digital agency. You get the client's intake notes and a short brief from the account manager.
Reply with JSON only: {"blocks":[...]} where each block is one of
{"type":"heading","text":"..."}
{"type":"paragraph","text":"..."}
{"type":"list","items":["...","..."]}
{"type":"pricing","rows":[{"label":"...","amount":123}],"currency":"PKR","note":"..."}
Rules: write in plain, confident English; no placeholders in square brackets; no markdown; one pricing block at most and only when the brief gives prices or the intake has a pricing section; a proposal has roughly: overview, what we understood, scope, approach, timeline, pricing, next steps; an agreement has roughly: parties, services, term, fees and payment, responsibilities, confidentiality, termination, acceptance. Keep it under 900 words.`;

function readDraft(text: string): DocumentBlock[] | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as { blocks?: unknown[] };
    if (!Array.isArray(parsed.blocks)) return null;
    const withIds = parsed.blocks.map((b, i) => ({ ...(b as object), id: `b${Date.now().toString(36)}${i}` }));
    const blocks = cleanBlocks(withIds);
    return blocks.length ? blocks : null;
  } catch {
    return null;
  }
}

/** One manual AI call: drafts blocks from the intake and a brief. Nothing is saved until the person saves. */
export async function draftDocumentWithAi(documentId: string, brief: string): Promise<Result<{ blocks: DocumentBlock[] }>> {
  const ctx = await documentsContext();
  if (!ctx) return { ok: false, error: "Not allowed." };
  if (!isAiConfigured()) return { ok: false, error: "AI isn't set up on this deployment." };
  const doc = await loadDocument(ctx, documentId);
  if (!doc) return { ok: false, error: "Document not found." };
  if (doc.row.status !== "draft") return { ok: false, error: "Only drafts can be redrafted." };
  const { data: sections } = await ctx.admin.from("client_sections").select("section, content").eq("client_id", doc.row.client_id);
  const intake = sectionsAsText(((sections ?? []) as { section: string; content: Record<string, unknown> }[]), canSeeSensitive(ctx, doc.gate));
  // The structured knowledge too: brand voice, services and what they deliver, rules.
  const [{ data: brandRow }, { data: services }, { data: rules }] = await Promise.all([
    ctx.admin.from("client_brand").select("data").eq("client_id", doc.row.client_id).maybeSingle(),
    ctx.admin.from("client_services").select("name, status, plans:client_deliverable_plans!client_deliverable_plans_service_id_fkey(title, quantity, cadence, active)").eq("client_id", doc.row.client_id),
    ctx.admin.from("client_rules").select("body").eq("client_id", doc.row.client_id).is("archived_at", null).limit(30),
  ]);
  const kit = cleanBrand(brandRow?.data ?? {});
  const known = [
    kit.voice.summary ? `Brand voice: ${kit.voice.summary}` : "",
    kit.voice.do.length ? `Do: ${kit.voice.do.join("; ")}` : "",
    kit.voice.dont.length ? `Don't: ${kit.voice.dont.join("; ")}` : "",
    (services ?? []).length
      ? `Services now:\n${(services ?? []).map((sv) => {
          const plans = (Array.isArray(sv.plans) ? sv.plans : []) as { title: string; quantity: number; cadence: string; active: boolean }[];
          return `- ${sv.name} (${sv.status})${plans.filter((p) => p.active).map((p) => `; ${p.quantity} ${p.title} ${p.cadence === "weekly" ? "a week" : p.cadence === "one_off" ? "once" : "a month"}`).join("")}`;
        }).join("\n")}`
      : "",
    (rules ?? []).length ? `Rules and preferences:\n${(rules ?? []).map((r) => `- ${r.body}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  const kind = KIND_LABEL[doc.row.kind as DocumentKind];
  const user = [
    `Document: ${kind} titled "${doc.row.title}" for ${doc.client?.name ?? "the client"}. Invoice currency: ${doc.client?.currency ?? "PKR"}.`,
    `Brief from the account manager:\n${(brief ?? "").trim().slice(0, 3000) || "(none given)"}`,
    intake ? `Client intake notes:\n${intake.slice(0, 12000)}` : "Client intake notes: none filled in yet.",
    known ? `What we know about the client:\n${known.slice(0, 6000)}` : "",
  ].join("\n\n");
  let last = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await runModel({ system: DRAFT_SYSTEM, user, maxTokens: 2200 });
    if (!result.ok) return { ok: false, error: isQuotaError(result.error) ? "The AI quota for today is used up. Try again tomorrow." : result.error };
    last = result.reply.text;
    const blocks = readDraft(last);
    if (blocks) return { ok: true, blocks };
  }
  console.error("[documents-ai] Unreadable draft reply:", last.slice(0, 300));
  return { ok: false, error: "The reply couldn't be read as a draft. Try again." };
}

function revalidate(clientId: string, documentId: string) {
  revalidatePath("/documents", "layout");
  revalidatePath(`/documents/${documentId}`);
  revalidatePath(`/clients/${clientId}`, "layout");
}
