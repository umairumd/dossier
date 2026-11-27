import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/server";

export interface ReportReactions {
  count: number;
  /** The other people, newest first, for the hover text. */
  names: string[];
  /** The signed-in person already gave one. */
  mine: boolean;
}

export type ReactionsByReport = Record<string, ReportReactions>;

export const EMPTY_REACTIONS: ReportReactions = { count: 0, names: [], mine: false };

/**
 * Thumbs up for several reports in one query, keyed by report id. Every
 * requested id is present, so a row or a reader can show its count at once.
 * Read under the caller's RLS: they only ever see reactions on reports they
 * can see.
 */
export const getReactionsForReports = cache(async (reportIds: string[]): Promise<ReactionsByReport> => {
  const out: ReactionsByReport = Object.fromEntries(reportIds.map((id) => [id, { ...EMPTY_REACTIONS, names: [] }]));
  if (reportIds.length === 0) return out;
  const [supabase, user] = await Promise.all([createClient(), getAuthUser()]);
  const { data, error } = await supabase
    .from("report_reactions")
    .select("report_id, profile_id, created_at, profiles!report_reactions_profile_id_fkey(full_name)")
    .in("report_id", reportIds)
    .order("created_at", { ascending: false });
  // Before the migration runs there is no table: no reactions, not an error page.
  if (error || !data) return out;
  type Row = { report_id: string; profile_id: string; profiles: { full_name: string } | { full_name: string }[] | null };
  for (const row of data as unknown as Row[]) {
    const entry = out[row.report_id];
    if (!entry) continue;
    const person = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    entry.count += 1;
    // Others by name; the viewer is "mine" and shown as "You".
    if (user && row.profile_id === user.id) entry.mine = true;
    else if (person?.full_name) entry.names.push(person.full_name);
  }
  return out;
});
