"use server";

import { HANDBOOK_KIND_LABELS } from "@/lib/handbook/format";
import { STAGES } from "@/lib/hiring/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import type { HandbookKind } from "@/types/handbook";

export type SearchHit = {
  id: string;
  title: string;
  /** One quiet line under the title: a designation, a stage, a status. */
  detail?: string | null;
  href: string;
};

export type SearchResults = {
  people: SearchHit[];
  applicants: SearchHit[];
  tasks: SearchHit[];
  handbook: SearchHit[];
};

function escapeIlikePattern(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function openingTitle(opening: { title: string } | { title: string }[] | null): string | null {
  const one = Array.isArray(opening) ? opening[0] : opening;
  return one?.title ?? null;
}

const EMPTY: SearchResults = { people: [], applicants: [], tasks: [], handbook: [] };
const LIMIT = 5;

const TASK_STATUS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
};

const STAGE: Record<string, string> = Object.fromEntries(STAGES.map((stage) => [stage.key, stage.label]));

/**
 * Everything the command palette can jump to, for the signed-in person.
 * People, tasks and Handbook go through the user's client, so RLS decides
 * what they can see; applicants come from the admin client and only for
 * owners and admins, who are the only ones with a Hiring page.
 */
export async function searchEverything(raw: string): Promise<SearchResults> {
  const query = raw.trim().slice(0, 80);
  if (query.length < 2) return EMPTY;

  const profile = await getCurrentProfile();
  if (!profile?.is_active) return EMPTY;

  const supabase = await createClient();
  const pattern = `%${escapeIlikePattern(query)}%`;
  const isAdmin = profile.role === "owner" || profile.role === "admin";
  const canOpenProfiles = isAdmin || profile.role === "manager" || profile.is_supervisor;

  const settings = await getOrganizationSettings();
  const handbookOpen = isAdmin || Boolean(settings.handbookLaunchedAt);

  const [people, tasks, docs, applicants] = await Promise.all([
    canOpenProfiles
      ? supabase
          .from("profiles")
          .select("id, full_name, designation")
          .eq("is_active", true)
          .ilike("full_name", pattern)
          .order("full_name")
          .limit(LIMIT)
      : Promise.resolve({ data: [] as { id: string; full_name: string; designation: string | null }[] }),
    supabase
      .from("tasks")
      .select("id, title, status")
      .is("archived_at", null)
      .ilike("title", pattern)
      .order("updated_at", { ascending: false })
      .limit(LIMIT),
    handbookOpen
      ? supabase
          .from("handbook_docs")
          .select("id, slug, title, kind")
          .gt("version", 0)
          .is("archived_at", null)
          .ilike("title", pattern)
          .order("title")
          .limit(LIMIT)
      : Promise.resolve({ data: [] as { id: string; slug: string; title: string; kind: string | null }[] }),
    isAdmin && profile.organization_id
      ? createAdminClient()
          .from("hiring_applications")
          .select("id, full_name, stage, opening:hiring_openings!inner(title)")
          .eq("organization_id", profile.organization_id)
          .is("archived_at", null)
          .or(`full_name.ilike.${pattern},email.ilike.${pattern}`)
          .order("submitted_at", { ascending: false })
          .limit(LIMIT)
      : Promise.resolve({ data: [] as { id: string; full_name: string; stage: string; opening: { title: string } | null }[] }),
  ]);

  return {
    people: (people.data ?? []).map((row) => ({
      id: row.id,
      title: row.full_name,
      detail: row.designation,
      href: `/employees/${row.id}`,
    })),
    tasks: (tasks.data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      detail: TASK_STATUS[row.status] ?? row.status,
      href: `/tasks?task=${row.id}`,
    })),
    handbook: (docs.data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      detail: HANDBOOK_KIND_LABELS[row.kind as HandbookKind] ?? row.kind,
      href: `/handbook/${row.slug}`,
    })),
    applicants: (applicants.data ?? []).map((row) => ({
      id: row.id,
      title: row.full_name,
      detail: [openingTitle(row.opening), STAGE[row.stage] ?? row.stage].filter(Boolean).join(" · "),
      href: `/hiring/applicants/${row.id}`,
    })),
  };
}
