"use server";

import { revalidatePath } from "next/cache";
import { actor, gateFor, optional, revalidateClient, staleMessage, text, UUID, type ActionResult } from "@/lib/clients/action-helpers";
import { canManageClients, whoHearsAboutClients } from "@/lib/clients/access";
import { generateDeliverables, isPeriod, stageToStatus } from "@/lib/clients/deliverables";
import { isDiscipline } from "@/lib/clients/disciplines";
import { diffFields, recordClientEvent } from "@/lib/clients/events";
import { isCurrency } from "@/lib/clients/money";
import {
  DELIVERABLE_STAGES,
  PLAN_CADENCES,
  PRICE_CYCLES,
  SERVICE_STATUSES,
  SERVICE_TYPES,
  type DeliverableStage,
} from "@/lib/clients/model";
import { notifyGrouped } from "@/lib/notifications/grouped";

// Services, deliverable plans and the deliverables themselves. Anyone who
// can see the client runs the work; prices only by people who bill it;
// removing a service only by leaders and "all clients" people.

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const TYPES = new Set(SERVICE_TYPES.map((t) => t.key));
const STATUSES = new Set(SERVICE_STATUSES.map((s) => s.key));
const CYCLES = new Set(PRICE_CYCLES.map((c) => c.key));
const CADENCES = new Set(PLAN_CADENCES.map((c) => c.key));
const STAGES = new Set(DELIVERABLE_STAGES.map((s) => s.key));

function revalidateWork(clientId: string) {
  revalidateClient(clientId);
  revalidatePath("/tasks");
}

/* ---------------- services ---------------- */

export interface ServiceInput {
  name: string;
  type: string;
  status: string;
  startsOn: string | null;
  endsOn: string | null;
  leadId: string | null;
  notes: string;
  /** Ignored for people who don't bill the client. */
  price: { amount: string; currency: string; cycle: string; invoiceLabel: string } | null;
}

const SERVICE_LABELS = { name: "Name", type: "Type", status: "Status", starts_on: "Starts", ends_on: "Ends", notes: "Notes" };

export async function saveClientService(clientId: string, serviceId: string | null, input: ServiceInput, openedAt: string | null): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx, gate } = gated;
  const name = text(input.name, 120);
  if (!name) return { ok: false, error: "Name the service." };
  const startsOn = isDate(input.startsOn) ? input.startsOn : null;
  const endsOn = isDate(input.endsOn) ? input.endsOn : null;
  if (startsOn && endsOn && endsOn < startsOn) return { ok: false, error: "The end date is before the start date." };
  let leadId: string | null = null;
  if (input.leadId) {
    if (!UUID.test(input.leadId)) return { ok: false, error: "Pick the lead from the list." };
    const { data: lead } = await ctx.admin.from("profiles").select("id").eq("id", input.leadId).eq("organization_id", ctx.orgId).eq("is_active", true).maybeSingle();
    if (!lead) return { ok: false, error: "Pick the lead from the list." };
    leadId = lead.id;
  }
  const row = {
    name,
    type: TYPES.has(input.type as never) ? input.type : "other",
    status: STATUSES.has(input.status as never) ? input.status : "active",
    starts_on: startsOn,
    ends_on: endsOn,
    lead_id: leadId,
    notes: optional(input.notes, 2000),
  };
  const now = new Date().toISOString();
  let id = serviceId;
  if (serviceId) {
    if (!UUID.test(serviceId)) return { ok: false, error: "Service not found." };
    const { data: before } = await ctx.admin.from("client_services").select("name, type, status, starts_on, ends_on, notes, updated_at").eq("id", serviceId).eq("client_id", clientId).maybeSingle();
    if (!before) return { ok: false, error: "Service not found." };
    if (openedAt && before.updated_at !== openedAt) return { ok: false, error: staleMessage("service") };
    const { error } = await ctx.admin.from("client_services").update({ ...row, updated_at: now }).eq("id", serviceId);
    if (error) return { ok: false, error: "Couldn't save the service." };
    const changes = diffFields(before, row, SERVICE_LABELS);
    if (changes.length) await recordClientEvent({ orgId: ctx.orgId, clientId, type: "service.edited", actor: actor(ctx), entity: { type: "client_service", id: serviceId }, data: { name, changes } });
  } else {
    const { count } = await ctx.admin.from("client_services").select("id", { count: "exact", head: true }).eq("client_id", clientId);
    if ((count ?? 0) >= 50) return { ok: false, error: "That's 50 services, the most one client keeps." };
    const { data: created, error } = await ctx.admin
      .from("client_services")
      .insert({ organization_id: ctx.orgId, client_id: clientId, ...row, created_by: ctx.me.id, position: Date.now() / 1000 })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: "Couldn't add the service." };
    id = created.id as string;
    await recordClientEvent({ orgId: ctx.orgId, clientId, type: "service.added", actor: actor(ctx), entity: { type: "client_service", id }, data: { name, type: row.type } });
  }

  // The price: only people who bill this client set it.
  if (gate.invoices && input.price && id) {
    const raw = String(input.price.amount ?? "").replace(/[,\s]/g, "");
    const amount = raw === "" ? null : Number(raw);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return { ok: false, error: "The price must be a number." };
    const currency = isCurrency(input.price.currency) ? input.price.currency : gate.currency;
    const { error } = await ctx.admin.from("client_service_prices").upsert(
      {
        service_id: id,
        client_id: clientId,
        amount: amount === null ? null : Math.round(amount * 100) / 100,
        currency,
        cycle: CYCLES.has(input.price.cycle as never) ? input.price.cycle : "monthly",
        invoice_label: optional(input.price.invoiceLabel, 200),
        updated_at: now,
      },
      { onConflict: "service_id" },
    );
    if (error) return { ok: false, error: "The service is saved, but its price couldn't be." };
  }
  revalidateWork(clientId);
  return { ok: true, id: id as string };
}

/** Removes a service with its plans. Its deliverables stay (as tasks), unlinked. */
export async function removeClientService(clientId: string, serviceId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!canManageClients(ctx)) return { ok: false, error: "Only owners, admins and people with every client can remove a service. End it instead." };
  if (!UUID.test(serviceId)) return { ok: false, error: "Service not found." };
  const { data: removed } = await ctx.admin.from("client_services").delete().eq("id", serviceId).eq("client_id", clientId).select("name").maybeSingle();
  if (!removed) return { ok: false, error: "Service not found." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "service.removed", actor: actor(ctx), data: { name: removed.name } });
  revalidateWork(clientId);
  return { ok: true };
}

/* ---------------- plans ---------------- */

export interface PlanInput {
  serviceId: string;
  title: string;
  quantity: number;
  cadence: string;
  discipline: string | null;
  channelIds: string[];
  specs: string;
  assigneeId: string | null;
  active: boolean;
}

export async function saveDeliverablePlan(clientId: string, planId: string | null, input: PlanInput, openedAt: string | null): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const title = text(input.title, 120);
  if (!title) return { ok: false, error: "Say what gets delivered (e.g. Feed post)." };
  const quantity = Math.round(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 60) return { ok: false, error: "How many: 1 to 60." };
  if (!UUID.test(input.serviceId)) return { ok: false, error: "Pick the service." };
  const { data: service } = await ctx.admin.from("client_services").select("id").eq("id", input.serviceId).eq("client_id", clientId).maybeSingle();
  if (!service) return { ok: false, error: "Pick the service." };
  // Channels of this client only; the assignee must be able to see the client.
  const channelIds = (Array.isArray(input.channelIds) ? input.channelIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 10);
  const { data: channels } = channelIds.length ? await ctx.admin.from("client_channels").select("id").in("id", channelIds).eq("client_id", clientId) : { data: [] };
  let assigneeId: string | null = null;
  if (input.assigneeId) {
    if (!UUID.test(input.assigneeId)) return { ok: false, error: "Pick who does it from the crew." };
    const { data: seat } = await ctx.admin.from("client_managers").select("profile_id").eq("client_id", clientId).eq("profile_id", input.assigneeId).maybeSingle();
    const { data: wide } = seat ? { data: null } : await ctx.admin.from("profiles").select("id").eq("id", input.assigneeId).eq("organization_id", ctx.orgId).eq("is_active", true).or("role.in.(owner,admin),client_access.eq.all").maybeSingle();
    if (!seat && !wide) return { ok: false, error: "Put them on the crew first, then pick them here." };
    assigneeId = input.assigneeId;
  }
  const row = {
    service_id: service.id,
    title,
    quantity,
    cadence: CADENCES.has(input.cadence as never) ? input.cadence : "monthly",
    discipline: isDiscipline(input.discipline) ? input.discipline : null,
    channel_ids: (channels ?? []).map((c) => c.id as string),
    specs: optional(input.specs, 1000),
    assignee_id: assigneeId,
    active: input.active !== false,
  };
  const now = new Date().toISOString();
  let id = planId;
  if (planId) {
    if (!UUID.test(planId)) return { ok: false, error: "Plan not found." };
    const { data: before } = await ctx.admin.from("client_deliverable_plans").select("updated_at").eq("id", planId).eq("client_id", clientId).maybeSingle();
    if (!before) return { ok: false, error: "Plan not found." };
    if (openedAt && before.updated_at !== openedAt) return { ok: false, error: staleMessage("plan") };
    const { error } = await ctx.admin.from("client_deliverable_plans").update({ ...row, updated_at: now }).eq("id", planId);
    if (error) return { ok: false, error: "Couldn't save the plan." };
  } else {
    const { count } = await ctx.admin.from("client_deliverable_plans").select("id", { count: "exact", head: true }).eq("client_id", clientId);
    if ((count ?? 0) >= 100) return { ok: false, error: "That's 100 plans, the most one client keeps." };
    const { data: created, error } = await ctx.admin
      .from("client_deliverable_plans")
      .insert({ organization_id: ctx.orgId, client_id: clientId, ...row, position: Date.now() / 1000 })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: "Couldn't add the plan." };
    id = created.id as string;
  }
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "plan.saved", actor: actor(ctx), entity: { type: "client_plan", id: id as string }, data: { title, quantity, cadence: row.cadence, created: !planId } });
  revalidateWork(clientId);
  return { ok: true, id: id as string };
}

export async function removeDeliverablePlan(clientId: string, planId: string): Promise<ActionResult> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!UUID.test(planId)) return { ok: false, error: "Plan not found." };
  const { data: removed } = await ctx.admin.from("client_deliverable_plans").delete().eq("id", planId).eq("client_id", clientId).select("title").maybeSingle();
  if (!removed) return { ok: false, error: "Plan not found." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "plan.removed", actor: actor(ctx), data: { title: removed.title } });
  revalidateWork(clientId);
  return { ok: true };
}

/* ---------------- deliverables ---------------- */

/** Makes a month's deliverables from the plans now (the nightly run does it too). */
export async function createMonthDeliverables(clientId: string, period: string): Promise<ActionResult<{ created: number }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  if (!isPeriod(period)) return { ok: false, error: "Pick a month." };
  const result = await generateDeliverables(ctx.admin, { orgId: ctx.orgId, clientId, period, actor: actor(ctx) });
  revalidateWork(clientId);
  return { ok: true, created: result.created };
}

async function loadDeliverable(clientId: string, taskId: string) {
  const gated = await gateFor(clientId);
  if ("error" in gated) return gated;
  if (!UUID.test(taskId)) return { error: "Deliverable not found." };
  const { data: task } = await gated.ctx.admin
    .from("tasks")
    .select("id, title, stage, status, owner_id, created_by, revisions, done_at")
    .eq("id", taskId)
    .eq("client_id", clientId)
    .eq("organization_id", gated.ctx.orgId)
    .is("archived_at", null)
    .maybeSingle();
  if (!task) return { error: "Deliverable not found." };
  return { ...gated, task };
}

/** Moves a deliverable along: To do → … → Approved → Delivered. Its task status follows. */
export async function setDeliverableStage(clientId: string, taskId: string, stage: DeliverableStage): Promise<ActionResult> {
  const loaded = await loadDeliverable(clientId, taskId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx, gate, task } = loaded;
  if (!STAGES.has(stage)) return { ok: false, error: "Unknown stage." };
  if (task.stage === stage) return { ok: true };
  const now = new Date().toISOString();
  const status = stageToStatus(stage);
  const { error } = await ctx.admin
    .from("tasks")
    .update({
      stage,
      status,
      done_at: status === "done" ? (task.done_at ?? now) : null,
      // "Changes asked" counts a round of revisions.
      revisions: stage === "changes" ? (task.revisions ?? 0) + 1 : (task.revisions ?? 0),
      updated_at: now,
    })
    .eq("id", taskId);
  if (error) return { ok: false, error: "Couldn't move the deliverable." };
  const label = DELIVERABLE_STAGES.find((s) => s.key === stage)?.label ?? stage;
  await ctx.admin.from("task_updates").insert({ task_id: taskId, author_id: ctx.me.id, kind: "event", body: `Moved to ${label}`, meta: { stage } });
  const type = stage === "approved" ? "deliverable.approved" : stage === "delivered" ? "deliverable.delivered" : "deliverable.stage";
  await recordClientEvent({ orgId: ctx.orgId, clientId, type, actor: actor(ctx), entity: { type: "task", id: taskId }, data: { title: task.title, from: task.stage, to: stage } });
  // The person doing it hears about client feedback and approvals.
  if ((stage === "changes" || stage === "approved") && task.owner_id && task.owner_id !== ctx.me.id) {
    await notifyGrouped(ctx.admin, {
      orgId: ctx.orgId,
      recipientIds: await whoHearsAboutClients(ctx.admin, [task.owner_id]),
      type: stage === "approved" ? "task_done" : "task_commented",
      entityType: "task",
      entityId: taskId,
      title: () => (stage === "approved" ? `${task.title} was approved` : `Changes asked on ${task.title}`),
      body: () => `${gate.name} · by ${ctx.me.full_name}`,
    });
  }
  revalidateWork(clientId);
  return { ok: true };
}

/** Gives a deliverable to someone who can see the client. */
export async function assignDeliverable(clientId: string, taskId: string, ownerId: string | null): Promise<ActionResult> {
  const loaded = await loadDeliverable(clientId, taskId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx, gate, task } = loaded;
  if (ownerId) {
    if (!UUID.test(ownerId)) return { ok: false, error: "Pick someone from the crew." };
    const { data: seat } = await ctx.admin.from("client_managers").select("profile_id").eq("client_id", clientId).eq("profile_id", ownerId).maybeSingle();
    const { data: wide } = seat ? { data: null } : await ctx.admin.from("profiles").select("id").eq("id", ownerId).eq("organization_id", ctx.orgId).eq("is_active", true).or("role.in.(owner,admin),client_access.eq.all").maybeSingle();
    if (!seat && !wide) return { ok: false, error: "Put them on the crew first." };
  }
  const { error } = await ctx.admin.from("tasks").update({ owner_id: ownerId, updated_at: new Date().toISOString() }).eq("id", taskId);
  if (error) return { ok: false, error: "Couldn't assign the deliverable." };
  if (ownerId && ownerId !== ctx.me.id) {
    await notifyGrouped(ctx.admin, {
      orgId: ctx.orgId,
      recipientIds: await whoHearsAboutClients(ctx.admin, [ownerId]),
      type: "task_assigned",
      entityType: "task",
      entityId: taskId,
      title: () => `${ctx.me.full_name} gave you ${task.title}`,
      body: () => gate.name,
    });
  }
  revalidateWork(clientId);
  return { ok: true };
}

/** Moves a deliverable's due date. */
export async function setDeliverableDue(clientId: string, taskId: string, dueDate: string | null): Promise<ActionResult> {
  const loaded = await loadDeliverable(clientId, taskId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { ctx } = loaded;
  if (dueDate !== null && !isDate(dueDate)) return { ok: false, error: "Pick a date." };
  const { error } = await ctx.admin.from("tasks").update({ due_date: dueDate, updated_at: new Date().toISOString() }).eq("id", taskId);
  if (error) return { ok: false, error: "Couldn't change the date." };
  revalidateWork(clientId);
  return { ok: true };
}

/** An extra deliverable outside the plans (a one-off request). */
export async function addDeliverable(clientId: string, input: { title: string; serviceId: string | null; period: string; dueDate: string | null; ownerId: string | null; stage?: DeliverableStage }): Promise<ActionResult<{ id: string }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx } = gated;
  const title = text(input.title, 200);
  if (!title) return { ok: false, error: "Name the deliverable." };
  if (!isPeriod(input.period)) return { ok: false, error: "Pick a month." };
  const stage: DeliverableStage = input.stage && STAGES.has(input.stage) ? input.stage : "todo";
  let serviceId: string | null = null;
  if (input.serviceId) {
    const { data: service } = UUID.test(input.serviceId) ? await ctx.admin.from("client_services").select("id").eq("id", input.serviceId).eq("client_id", clientId).maybeSingle() : { data: null };
    if (!service) return { ok: false, error: "Pick the service." };
    serviceId = service.id as string;
  }
  const { data: created, error } = await ctx.admin
    .from("tasks")
    .insert({
      organization_id: ctx.orgId,
      title,
      status: stageToStatus(stage),
      priority: "normal",
      labels: [],
      owner_id: null,
      due_date: isDate(input.dueDate) ? input.dueDate : null,
      created_by: ctx.me.id,
      client_id: clientId,
      service_id: serviceId,
      period: input.period,
      stage,
      position: Date.now() / 1000,
    })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "Couldn't add the deliverable." };
  await recordClientEvent({ orgId: ctx.orgId, clientId, type: "deliverables.created", actor: actor(ctx), entity: { type: "task", id: created.id }, data: { period: input.period, count: 1, title } });
  if (input.ownerId) {
    const assigned = await assignDeliverable(clientId, created.id as string, input.ownerId);
    if (!assigned.ok) return { ok: false, error: `Added, but ${assigned.error.charAt(0).toLowerCase()}${assigned.error.slice(1)}` };
  }
  revalidateWork(clientId);
  return { ok: true, id: created.id as string };
}

/* ---------------- invoices from services ---------------- */

/** Invoice lines from the client's active, priced services (for people who bill it). */
export async function getServiceInvoiceLines(clientId: string): Promise<ActionResult<{ lines: { description: string; unitPrice: number; currency: string }[] }>> {
  const gated = await gateFor(clientId);
  if ("error" in gated) return { ok: false, error: gated.error };
  const { ctx, gate } = gated;
  if (!gate.invoices) return { ok: false, error: "You don't have invoices for this client." };
  const { data } = await ctx.admin
    .from("client_services")
    .select("name, status, position, price:client_service_prices!client_service_prices_service_id_fkey(amount, currency, invoice_label)")
    .eq("client_id", clientId)
    .eq("status", "active")
    .order("position", { ascending: true });
  const lines = (data ?? []).flatMap((s) => {
    const price = Array.isArray(s.price) ? s.price[0] : s.price;
    const amount = price?.amount === null || price?.amount === undefined ? null : Number(price.amount);
    if (amount === null) return [];
    return [{ description: ((price?.invoice_label as string | null) || (s.name as string)).slice(0, 400), unitPrice: amount, currency: (price?.currency as string | null) ?? gate.currency }];
  });
  return { ok: true, lines };
}
