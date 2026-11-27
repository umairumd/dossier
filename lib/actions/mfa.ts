"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthUser } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";

// Two-step sign-in. Turning it on and entering codes happens in the browser
// with the person's own session (Supabase Auth owns the secret). The server's
// part is small:
//   - keep a "two_step" flag in the account's app_metadata in step with
//     reality, so every page load can tell from the token alone whether a
//     password-only session must be sent to /mfa;
//   - let an owner or admin switch it off for someone who lost their phone.

type Result = { success: true; enabled?: boolean } | { success: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function hasVerifiedFactor(userId: string): Promise<boolean | null> {
  const { data, error } = await createAdminClient().auth.admin.mfa.listFactors({ userId });
  if (error) {
    console.error("[two-step] Could not list factors:", error.message);
    return null;
  }
  return (data?.factors ?? []).some((factor) => factor.status === "verified");
}

async function writeFlag(userId: string, enabled: boolean): Promise<boolean> {
  const admin = createAdminClient();
  const { data: account } = await admin.auth.admin.getUserById(userId);
  const current = (account?.user?.app_metadata ?? {}) as Record<string, unknown>;
  if (current.two_step === enabled) return true;
  const { error } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...current, two_step: enabled },
  });
  if (error) {
    console.error("[two-step] Could not update the account flag:", error.message);
    return false;
  }
  return true;
}

/**
 * Called by the browser right after two-step sign-in is turned on or off.
 * It never trusts the caller: the flag is set from what Supabase Auth says
 * the account's factors are.
 */
export async function syncTwoStepFlag(): Promise<Result> {
  const user = await getAuthUser();
  if (!user) return { success: false, error: "Not signed in." };
  const enabled = await hasVerifiedFactor(user.userId);
  if (enabled === null) return { success: false, error: "Couldn't check two-step sign-in. Try again." };
  if (!(await writeFlag(user.userId, enabled))) {
    return { success: false, error: "Couldn't save the change. Try again." };
  }
  revalidatePath("/settings");
  return { success: true, enabled };
}

/**
 * Owners and admins: switch two-step sign-in off for someone who has lost
 * their phone. Only an owner can do it for an owner. The person signs in
 * with their password alone afterwards and can turn it on again.
 */
export async function resetTwoStep(employeeId: string): Promise<Result> {
  try {
    await requireAdminUser();
  } catch {
    return { success: false, error: "Only owners and admins can do this." };
  }
  const me = await getCurrentProfile();
  if (!me?.organization_id || !UUID.test(employeeId)) return { success: false, error: "Not found." };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("id, user_id, role, organization_id")
    .eq("id", employeeId)
    .maybeSingle();
  if (!target || target.organization_id !== me.organization_id) {
    return { success: false, error: "Not found." };
  }
  if (target.role === "owner" && me.role !== "owner") {
    return { success: false, error: "Only an owner can do this for an owner." };
  }

  // Two-step belongs to the account, which may also be a member elsewhere.
  const accountId = target.user_id as string;
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: accountId });
  if (error) return { success: false, error: "Couldn't check their two-step sign-in." };
  const factors = data?.factors ?? [];
  for (const factor of factors) {
    const { error: deleteError } = await admin.auth.admin.mfa.deleteFactor({
      id: factor.id,
      userId: accountId,
    });
    if (deleteError) {
      console.error("[two-step] Could not remove a factor:", deleteError.message);
      return { success: false, error: "Couldn't switch it off. Try again." };
    }
  }
  await writeFlag(accountId, false);
  revalidatePath(`/people/${employeeId}`);
  return { success: true, enabled: factors.some((factor) => factor.status === "verified") };
}
