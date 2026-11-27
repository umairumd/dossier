"use server";

import { revalidatePath } from "next/cache";
import { forgetMuteState } from "@/lib/helpers/activity-log";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Testing mode: an owner's own actions stop being written to the activity
 * log. Owners only, their own account only; the switch itself is not logged
 * either way, since the point is to leave no trace while trying things.
 */
export async function setTestingMode(on: boolean): Promise<Result> {
  const me = await getCurrentProfile();
  if (!me || me.role !== "owner") return { ok: false, error: "Only owners can switch testing mode." };
  const { error } = await createAdminClient().from("profiles").update({ activity_muted: Boolean(on) }).eq("id", me.id);
  if (error) return { ok: false, error: "Couldn't change testing mode." };
  forgetMuteState(me.id);
  revalidatePath("/", "layout");
  return { ok: true };
}
