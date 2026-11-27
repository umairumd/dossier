import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

/** The active organization's name (row level security shows only the ones the account belongs to). */
export const getOrganizationName = cache(async (): Promise<string | null> => {
  const [supabase, me] = await Promise.all([createClient(), getCurrentProfile()]);
  if (!me?.organization_id) return null;
  const { data } = await supabase.from("organizations").select("name").eq("id", me.organization_id).maybeSingle();
  return data?.name ?? null;
});
