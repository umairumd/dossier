"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/helpers/activity-log";
import { createNotification } from "@/lib/notifications/create";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getAuthUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Result = { ok: true; on: boolean; count: number } | { ok: false; error: string };

/**
 * Give a report a thumbs up, or take yours back. Whoever can see the report
 * may (the report is read under the caller's own RLS first). Not on your
 * own report. The author hears about the first one from each person; taking
 * it back is quiet.
 */
export async function toggleReportReaction(reportId: string): Promise<Result> {
  if (!UUID.test(reportId)) return { ok: false, error: "Report not found." };
  const [supabase, user] = await Promise.all([createClient(), getAuthUser()]);
  if (!user) return { ok: false, error: "Sign in again." };
  const { data: report } = await supabase.from("daily_reports").select("id, author_id, report_date").eq("id", reportId).maybeSingle();
  if (!report) return { ok: false, error: "Report not found." };
  if (report.author_id === user.id) return { ok: false, error: "That's your own report." };

  const admin = createAdminClient();
  const { data: existing } = await admin.from("report_reactions").select("report_id").eq("report_id", reportId).eq("profile_id", user.id).maybeSingle();
  if (existing) {
    await admin.from("report_reactions").delete().eq("report_id", reportId).eq("profile_id", user.id);
  } else {
    const { error } = await admin.from("report_reactions").insert({ report_id: reportId, profile_id: user.id });
    if (error && error.code !== "23505") return { ok: false, error: "Couldn't save that." };
  }
  const { count } = await admin.from("report_reactions").select("report_id", { count: "exact", head: true }).eq("report_id", reportId);

  if (!existing) {
    const [{ data: me }, { data: author }] = await Promise.all([
      admin.from("profiles").select("organization_id, full_name").eq("id", user.id).maybeSingle(),
      admin.from("profiles").select("full_name").eq("id", report.author_id).maybeSingle(),
    ]);
    if (me?.organization_id) {
      void createNotification({
        orgId: me.organization_id,
        profileId: report.author_id,
        type: "report_reaction",
        title: `${me.full_name ?? "Someone"} gave your report a thumbs up`,
        body: `Report of ${report.report_date}.`,
        entityType: "report",
        entityId: reportId,
      });
      void logActivity({
        orgId: me.organization_id,
        eventType: "report_reacted",
        actorId: user.id,
        actorName: me.full_name ?? undefined,
        targetId: report.author_id,
        targetName: author?.full_name ?? undefined,
        entityType: "report",
        entityId: reportId,
        metadata: { reportDate: report.report_date },
      });
    }
  }
  revalidatePath("/reports", "layout");
  return { ok: true, on: !existing, count: count ?? 0 };
}

/** The thumbs up on one report, for a reader opened from a place that didn't load them with the list. */
export async function readReportReactions(reportId: string): Promise<{ count: number; names: string[]; mine: boolean }> {
  if (!UUID.test(reportId)) return { count: 0, names: [], mine: false };
  const { getReactionsForReports } = await import("@/lib/supabase/queries/report-reactions");
  const all = await getReactionsForReports([reportId]);
  return all[reportId] ?? { count: 0, names: [], mine: false };
}
