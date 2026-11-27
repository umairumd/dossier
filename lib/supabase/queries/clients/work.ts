import { cache } from "react";
import { clientContext, gateClient } from "@/lib/clients/access";
import { isDiscipline } from "@/lib/clients/disciplines";
import type { ClientService, Deliverable, DeliverablePlan, DeliverableStage, PlanCadence, PriceCycle, ServiceStatus, ServiceType } from "@/lib/clients/model";
import { listFilesFor } from "@/lib/storage/files";
import { loadPeople } from "./timeline";

// What we do for a client: services, their deliverable plans, prices (for
// people who bill the client) and the deliverables of a month.

export const getClientServices = cache(async (clientId: string): Promise<ClientService[]> => {
  const ctx = await clientContext();
  if (!ctx) return [];
  const gate = await gateClient(ctx, clientId);
  if (!gate) return [];
  const [{ data: services }, { data: plans }, { data: prices }] = await Promise.all([
    ctx.admin
      .from("client_services")
      .select("id, name, type, status, starts_on, ends_on, lead_id, notes, updated_at")
      .eq("client_id", clientId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    ctx.admin
      .from("client_deliverable_plans")
      .select("id, service_id, title, quantity, cadence, discipline, channel_ids, specs, assignee_id, active, updated_at")
      .eq("client_id", clientId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    gate.invoices
      ? ctx.admin.from("client_service_prices").select("service_id, amount, currency, cycle, invoice_label").eq("client_id", clientId)
      : Promise.resolve({ data: [] as { service_id: string; amount: number | null; currency: string | null; cycle: PriceCycle; invoice_label: string | null }[] }),
  ]);
  const priceBy = new Map((prices ?? []).map((p) => [p.service_id as string, p]));
  const plansBy = new Map<string, DeliverablePlan[]>();
  for (const p of plans ?? []) {
    const list = plansBy.get(p.service_id as string) ?? [];
    list.push({
      id: p.id as string,
      serviceId: p.service_id as string,
      title: p.title as string,
      quantity: p.quantity as number,
      cadence: p.cadence as PlanCadence,
      discipline: isDiscipline(p.discipline) ? p.discipline : null,
      channelIds: (p.channel_ids as string[] | null) ?? [],
      specs: (p.specs as string | null) ?? null,
      assigneeId: (p.assignee_id as string | null) ?? null,
      active: Boolean(p.active),
      updatedAt: p.updated_at as string,
    });
    plansBy.set(p.service_id as string, list);
  }
  return (services ?? []).map((s) => {
    const price = priceBy.get(s.id as string);
    return {
      id: s.id as string,
      name: s.name as string,
      type: s.type as ServiceType,
      status: s.status as ServiceStatus,
      startsOn: (s.starts_on as string | null) ?? null,
      endsOn: (s.ends_on as string | null) ?? null,
      leadId: (s.lead_id as string | null) ?? null,
      notes: (s.notes as string | null) ?? null,
      updatedAt: s.updated_at as string,
      price: gate.invoices
        ? {
            amount: price?.amount === null || price?.amount === undefined ? null : Number(price.amount),
            currency: (price?.currency as string | null) ?? null,
            cycle: ((price?.cycle as PriceCycle | undefined) ?? "monthly"),
            invoiceLabel: (price?.invoice_label as string | null) ?? null,
          }
        : null,
      plans: plansBy.get(s.id as string) ?? [],
    };
  });
});

interface TaskRow {
  id: string;
  title: string;
  stage: DeliverableStage | null;
  status: string;
  service_id: string | null;
  plan_id: string | null;
  period: string | null;
  due_date: string | null;
  owner_id: string | null;
  revisions: number | null;
}

/** A month's deliverables (and one-off ones that are not delivered yet). */
export async function getClientDeliverables(clientId: string, period: string): Promise<Deliverable[]> {
  const ctx = await clientContext();
  if (!ctx || !(await gateClient(ctx, clientId))) return [];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return [];
  const [year, month] = period.split("-").map(Number);
  const monthEnd = `${period}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;
  const { data } = await ctx.admin
    .from("tasks")
    .select("id, title, stage, status, service_id, plan_id, period, due_date, owner_id, revisions")
    .eq("client_id", clientId)
    .eq("organization_id", ctx.orgId)
    .is("archived_at", null)
    .or(`period.eq.${period},and(period.eq.once,stage.neq.delivered),and(period.is.null,due_date.gte.${period}-01,due_date.lte.${monthEnd})`)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("position", { ascending: true })
    .limit(500);
  const rows = (data ?? []) as TaskRow[];
  const ids = rows.map((r) => r.id);
  const [people, { data: comments }, files, { data: steps }] = await Promise.all([
    loadPeople(ctx.admin, rows.map((r) => r.owner_id)),
    ids.length ? ctx.admin.from("task_updates").select("task_id").eq("kind", "comment").in("task_id", ids) : Promise.resolve({ data: [] as { task_id: string }[] }),
    listFilesFor(ctx.admin, "task", ids),
    ids.length ? ctx.admin.from("task_steps").select("task_id, done").in("task_id", ids) : Promise.resolve({ data: [] as { task_id: string; done: boolean }[] }),
  ]);
  const commentCount = new Map<string, number>();
  for (const c of comments ?? []) commentCount.set(c.task_id as string, (commentCount.get(c.task_id as string) ?? 0) + 1);
  const stepCount = new Map<string, { done: number; total: number }>();
  for (const st of steps ?? []) {
    const line = stepCount.get(st.task_id as string) ?? { done: 0, total: 0 };
    line.total += 1;
    if (st.done) line.done += 1;
    stepCount.set(st.task_id as string, line);
  }
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    stage: r.stage ?? (r.status === "done" ? "delivered" : r.status === "todo" ? "todo" : "in_progress"),
    serviceId: r.service_id,
    planId: r.plan_id,
    period: r.period,
    dueDate: r.due_date,
    owner: r.owner_id ? (people.get(r.owner_id) ?? null) : null,
    revisions: r.revisions ?? 0,
    commentCount: commentCount.get(r.id) ?? 0,
    fileCount: (files.get(r.id) ?? []).length,
    stepsDone: stepCount.get(r.id)?.done ?? 0,
    stepsTotal: stepCount.get(r.id)?.total ?? 0,
  }));
}

export interface MonthProgress {
  period: string;
  /** Per plan title: done (approved or delivered) of total. */
  lines: { title: string; done: number; total: number }[];
  done: number;
  total: number;
  late: number;
}

/** "November: posts 8/12 · reels 2/4", for the Overview. */
export async function getMonthProgress(clientId: string, period: string, today: string): Promise<MonthProgress> {
  const deliverables = (await getClientDeliverables(clientId, period)).filter((d) => d.period === period);
  const ctx = await clientContext();
  const planIds = [...new Set(deliverables.map((d) => d.planId).filter((id): id is string => Boolean(id)))];
  const { data: plans } = ctx && planIds.length
    ? await ctx.admin.from("client_deliverable_plans").select("id, title").in("id", planIds)
    : { data: [] as { id: string; title: string }[] };
  const titleBy = new Map((plans ?? []).map((p) => [p.id as string, p.title as string]));
  const lines = new Map<string, { title: string; done: number; total: number }>();
  let late = 0;
  for (const d of deliverables) {
    const title = (d.planId && titleBy.get(d.planId)) || "Other";
    const line = lines.get(title) ?? { title, done: 0, total: 0 };
    line.total += 1;
    const finished = d.stage === "approved" || d.stage === "delivered";
    if (finished) line.done += 1;
    else if (d.dueDate && d.dueDate < today) late += 1;
    lines.set(title, line);
  }
  const list = [...lines.values()];
  return { period, lines: list, done: list.reduce((n, l) => n + l.done, 0), total: list.reduce((n, l) => n + l.total, 0), late };
}
