import { createAdminClient } from "@/lib/supabase/admin";
import { notifyGrouped } from "@/lib/notifications/grouped";
import type { TaskStatus } from "@/types/task";
import { whoHearsAboutClients } from "./access";
import { recordClientEvent } from "./events";
import { DISCIPLINE_LABEL } from "./disciplines";
import type { DeliverableStage, PlanCadence } from "./model";

// Deliverables are tasks attached to a client (tasks.client_id). This file
// makes them from the client's deliverable plans, month by month, and keeps
// a deliverable's stage and its task status in step. Server only.

type AdminClient = ReturnType<typeof createAdminClient>;

/** The task status a stage shows as on task boards. */
export function stageToStatus(stage: DeliverableStage): TaskStatus {
  if (stage === "todo") return "todo";
  if (stage === "delivered") return "done";
  return "in_progress";
}

/** The stage after someone moved the task on a task board. */
export function statusToStage(status: TaskStatus, current: DeliverableStage | null): DeliverableStage {
  if (status === "done") return "delivered";
  if (status === "todo") return "todo";
  if (status === "in_progress") return !current || current === "todo" || current === "delivered" ? "in_progress" : current;
  return current ?? "in_progress";
}

export const isPeriod = (value: unknown): value is string => typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** "2026-11" → "Nov 2026" (short) or "November 2026". */
export function periodLabel(period: string, style: "short" | "long" = "long"): string {
  if (period === "once") return "One-off";
  const date = new Date(`${period}-01T00:00:00Z`);
  return date.toLocaleDateString("en-GB", { month: style === "short" ? "short" : "long", year: "numeric", timeZone: "UTC" });
}

export function shiftPeriod(period: string, months: number): string {
  const date = new Date(`${period}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

function daysInMonth(period: string): number {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The due dates of `count` items spread over a month (the last one on the last day). */
function spreadOverMonth(period: string, count: number): string[] {
  const days = daysInMonth(period);
  return Array.from({ length: count }, (_, i) => `${period}-${String(Math.max(1, Math.round(((i + 1) * days) / count))).padStart(2, "0")}`);
}

/** Fridays (or the month's last day for a week cut short) of the weeks that start in the month. */
function weekEnds(period: string): string[] {
  const days = daysInMonth(period);
  const out: string[] = [];
  for (let d = 1; d <= days; d++) {
    const date = new Date(`${period}-${String(d).padStart(2, "0")}T00:00:00Z`);
    if (date.getUTCDay() === 1) out.push(`${period}-${String(Math.min(days, d + 4)).padStart(2, "0")}`);
  }
  return out;
}

interface PlanRow {
  id: string;
  service_id: string;
  title: string;
  quantity: number;
  cadence: PlanCadence;
  discipline: string | null;
  channel_ids: string[] | null;
  specs: string | null;
  assignee_id: string | null;
  service: { name: string; status: string; starts_on: string | null; ends_on: string | null } | { name: string; status: string; starts_on: string | null; ends_on: string | null }[] | null;
}

/** The slots a plan has in a month: title, sequence number and due date of each. */
export function planSlots(plan: { title: string; quantity: number; cadence: PlanCadence }, period: string): { seq: number; title: string; due: string | null; period: string }[] {
  const short = periodLabel(period, "short").split(" ")[0];
  if (plan.cadence === "one_off") {
    return Array.from({ length: plan.quantity }, (_, i) => ({
      seq: i + 1,
      title: plan.quantity > 1 ? `${plan.title} ${i + 1}/${plan.quantity}` : plan.title,
      due: null,
      period: "once",
    }));
  }
  if (plan.cadence === "weekly") {
    const weeks = weekEnds(period);
    const total = weeks.length * plan.quantity;
    return weeks.flatMap((due, w) =>
      Array.from({ length: plan.quantity }, (_, i) => {
        const seq = w * plan.quantity + i + 1;
        return { seq, title: `${plan.title} ${seq}/${total} · ${short}`, due, period };
      }),
    );
  }
  const dues = spreadOverMonth(period, plan.quantity);
  return dues.map((due, i) => ({
    seq: i + 1,
    title: plan.quantity > 1 ? `${plan.title} ${i + 1}/${plan.quantity} · ${short}` : `${plan.title} · ${short}`,
    due,
    period,
  }));
}

/**
 * Makes the month's deliverables for one client from its active plans.
 * Safe to run any number of times: a slot that exists is left alone (the
 * unique index on plan, period and slot makes sure of it).
 */
export async function generateDeliverables(
  admin: AdminClient,
  input: { orgId: string; clientId: string; period: string; actor: { id: string; name: string | null } | null },
): Promise<{ created: number }> {
  if (!isPeriod(input.period)) return { created: 0 };
  const monthStart = `${input.period}-01`;
  const monthEnd = `${input.period}-${String(daysInMonth(input.period)).padStart(2, "0")}`;
  const [{ data: client }, { data: plans }] = await Promise.all([
    admin.from("clients").select("name, status").eq("id", input.clientId).eq("organization_id", input.orgId).maybeSingle(),
    admin
      .from("client_deliverable_plans")
      .select("id, service_id, title, quantity, cadence, discipline, channel_ids, specs, assignee_id, service:client_services!client_deliverable_plans_service_id_fkey(name, status, starts_on, ends_on)")
      .eq("client_id", input.clientId)
      .eq("organization_id", input.orgId)
      .eq("active", true),
  ]);
  if (!client || client.status === "archived") return { created: 0 };

  const live = ((plans ?? []) as unknown as PlanRow[]).filter((plan) => {
    const service = Array.isArray(plan.service) ? plan.service[0] : plan.service;
    if (!service || service.status !== "active") return false;
    if (service.starts_on && service.starts_on > monthEnd) return false;
    if (service.ends_on && service.ends_on < monthStart) return false;
    return true;
  });
  if (live.length === 0) return { created: 0 };

  const { data: existing } = await admin
    .from("tasks")
    .select("plan_id, period, plan_seq")
    .in("plan_id", live.map((p) => p.id))
    .in("period", [input.period, "once"]);
  const taken = new Set((existing ?? []).map((row) => `${row.plan_id}|${row.period}|${row.plan_seq}`));

  // Channel names for the task details.
  const channelIds = [...new Set(live.flatMap((p) => p.channel_ids ?? []))];
  const { data: channels } = channelIds.length
    ? await admin.from("client_channels").select("id, platform, handle").in("id", channelIds)
    : { data: [] as { id: string; platform: string; handle: string | null }[] };
  const channelName = new Map((channels ?? []).map((c) => [c.id as string, `${c.platform}${c.handle ? ` @${String(c.handle).replace(/^@/, "")}` : ""}`]));

  const rows: Record<string, unknown>[] = [];
  const perAssignee = new Map<string, number>();
  for (const plan of live) {
    const service = Array.isArray(plan.service) ? plan.service[0] : plan.service;
    const details = [
      `${client.name} · ${service?.name ?? "Service"}`,
      plan.discipline ? `Discipline: ${DISCIPLINE_LABEL[plan.discipline as keyof typeof DISCIPLINE_LABEL] ?? plan.discipline}` : null,
      (plan.channel_ids ?? []).length ? `Channels: ${(plan.channel_ids ?? []).map((id) => channelName.get(id)).filter(Boolean).join(", ")}` : null,
      plan.specs ? `Specs: ${plan.specs}` : null,
    ].filter(Boolean).join("\n\n");
    for (const slot of planSlots(plan, input.period)) {
      if (taken.has(`${plan.id}|${slot.period}|${slot.seq}`)) continue;
      rows.push({
        organization_id: input.orgId,
        title: slot.title.slice(0, 200),
        details_md: details.slice(0, 10000),
        status: "todo",
        priority: "normal",
        labels: [client.name.slice(0, 30)],
        owner_id: plan.assignee_id,
        due_date: slot.due,
        created_by: input.actor?.id ?? null,
        client_id: input.clientId,
        service_id: plan.service_id,
        plan_id: plan.id,
        period: slot.period,
        plan_seq: slot.seq,
        stage: "todo",
        position: slot.seq,
      });
      if (plan.assignee_id) perAssignee.set(plan.assignee_id, (perAssignee.get(plan.assignee_id) ?? 0) + 1);
    }
  }
  if (rows.length === 0) return { created: 0 };

  let created = 0;
  const { error } = await admin.from("tasks").insert(rows);
  if (!error) {
    created = rows.length;
  } else if (error.code === "23505") {
    // Someone (the nightly run, another person) made some of them meanwhile: add the rest one by one.
    for (const row of rows) {
      const { error: one } = await admin.from("tasks").insert(row);
      if (!one) created += 1;
    }
  } else {
    console.error("[deliverables] Could not create tasks:", error.message);
    return { created: 0 };
  }
  if (created === 0) return { created };

  await recordClientEvent({
    orgId: input.orgId,
    clientId: input.clientId,
    type: "deliverables.created",
    actor: input.actor,
    data: { period: input.period, count: created },
  });
  // One grouped notification per person: "8 deliverables for Caremark in November".
  for (const [profileId, count] of perAssignee) {
    if (profileId === input.actor?.id) continue;
    if (!(await whoHearsAboutClients(admin, [profileId])).length) continue;
    await notifyGrouped(admin, {
      orgId: input.orgId,
      recipientIds: [profileId],
      type: "task_assigned",
      entityType: "client_work",
      entityId: input.clientId,
      title: () => `${count} deliverable${count === 1 ? "" : "s"} for ${client.name} in ${periodLabel(input.period)}`,
      body: () => "Open the client's Work tab to see them.",
    });
  }
  return { created };
}

/** The nightly run: this month's deliverables for every client with plans. */
export async function generateAllDeliverables(admin: AdminClient, orgId: string, period: string): Promise<number> {
  const { data } = await admin
    .from("client_deliverable_plans")
    .select("client_id")
    .eq("organization_id", orgId)
    .eq("active", true);
  const clientIds = [...new Set((data ?? []).map((row) => row.client_id as string))];
  let total = 0;
  for (const clientId of clientIds) {
    total += (await generateDeliverables(admin, { orgId, clientId, period, actor: null })).created;
  }
  return total;
}
