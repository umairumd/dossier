import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

// Company holidays (org_holidays): days on which no one is expected to
// report. Marked from Attendance with "Mark day as holiday". Read with the
// service role, scoped to the signed-in person's organization.

/** The company holiday on this date, or null. */
export const getOrgHoliday = cache(async (date: string): Promise<{ name: string | null } | null> => {
  const me = await getCurrentProfile();
  if (!me?.organization_id) return null;
  const { data, error } = await createAdminClient()
    .from("org_holidays")
    .select("name")
    .eq("organization_id", me.organization_id)
    .eq("date", date)
    .maybeSingle();
  // Before the holidays migration is run there is no table: no holidays.
  if (error || !data) return null;
  return { name: (data.name as string | null) ?? null };
});
