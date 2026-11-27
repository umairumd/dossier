"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { isLeader } from "@/lib/helpers/access";
import type { Profile } from "@/types/profile";

type ClientAccess = Profile["client_access"];

type Result = { ok: true } | { ok: false; error: string };

/** Owners and admins decide who can see clients, money and documents. Leaders always can. */
export async function setPersonGrants(profileId: string, input: { clientAccess: ClientAccess; finance: boolean; documents: boolean }): Promise<Result> {
  const me = await getCurrentProfile();
  if (!me || !isLeader(me.role)) return { ok: false, error: "Only owners and admins can change access." };
  const clientAccess: ClientAccess = input.clientAccess === "all" || input.clientAccess === "assigned" ? input.clientAccess : "none";
  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ client_access: clientAccess, finance: Boolean(input.finance), documents: Boolean(input.documents) })
    .eq("id", profileId)
    .eq("organization_id", me.organization_id);
  if (error) return { ok: false, error: "Couldn't save the access." };
  revalidatePath(`/people/${profileId}`, "layout");
  revalidatePath("/people", "layout");
  return { ok: true };
}
