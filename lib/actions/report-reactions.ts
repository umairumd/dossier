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

export interface CommentReactions {
  count: number;
  /** Who else gave one, by name ("You" is not in here; see mine). */
  names: string[];
  mine: boolean;
}

/** The comments among `ids` the caller may see (read with their own token, so comment policies apply). */
async function visibleComments(ids: string[]): Promise<{ id: string; author_id: string }[]> {
  const clean = [...new Set(ids.filter((id) => UUID.test(id)))].slice(0, 200);
  if (clean.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("report_comments").select("id, author_id").in("id", clean);
  return (data ?? []) as { id: string; author_id: string }[];
}

/** Thumbs up on a set of comments, for the report reader. */
export async function readCommentReactions(commentIds: string[]): Promise<Record<string, CommentReactions>> {
  const user = await getAuthUser();
  if (!user || !Array.isArray(commentIds)) return {};
  const visible = await visibleComments(commentIds);
  if (visible.length === 0) return {};
  const { data } = await createAdminClient()
    .from("report_comment_reactions")
    .select("comment_id, profile_id, profile:profiles!report_comment_reactions_profile_id_fkey(full_name)")
    .in("comment_id", visible.map((c) => c.id))
    .order("created_at");
  const out: Record<string, CommentReactions> = {};
  for (const c of visible) out[c.id] = { count: 0, names: [], mine: false };
  type Row = { comment_id: string; profile_id: string; profile: { full_name: string | null } | { full_name: string | null }[] | null };
  for (const row of (data ?? []) as unknown as Row[]) {
    const entry = out[row.comment_id];
    if (!entry) continue;
    entry.count += 1;
    if (row.profile_id === user.id) entry.mine = true;
    else {
      const profile = Array.isArray(row.profile) ? row.profile[0] : row.profile;
      if (profile?.full_name) entry.names.push(profile.full_name);
    }
  }
  return out;
}

/** Give a comment a thumbs up, or take yours back. Not on your own comment. Quiet: no notification. */
export async function toggleCommentReaction(commentId: string): Promise<Result> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Sign in again." };
  const [comment] = await visibleComments([commentId]);
  if (!comment) return { ok: false, error: "Comment not found." };
  if (comment.author_id === user.id) return { ok: false, error: "That's your own comment." };

  const admin = createAdminClient();
  const { data: existing } = await admin.from("report_comment_reactions").select("comment_id").eq("comment_id", commentId).eq("profile_id", user.id).maybeSingle();
  if (existing) {
    await admin.from("report_comment_reactions").delete().eq("comment_id", commentId).eq("profile_id", user.id);
  } else {
    const { error } = await admin.from("report_comment_reactions").insert({ comment_id: commentId, profile_id: user.id });
    if (error && error.code !== "23505") return { ok: false, error: "Couldn't save that." };
  }
  const { count } = await admin.from("report_comment_reactions").select("comment_id", { count: "exact", head: true }).eq("comment_id", commentId);
  return { ok: true, on: !existing, count: count ?? 0 };
}
