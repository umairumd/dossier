"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createOrganizationFor } from "@/lib/organizations/create";
import { membershipsOf, setActiveOrganization } from "@/lib/organizations/active";
import { forgetOrganization, rememberOrganization } from "@/lib/organizations/session-org";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthUser } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { rateLimit } from "@/lib/security/rate-limit";

type Result = { ok: true } | { ok: false; error: string };

/** Act in another of your organizations from now on. */
export async function switchOrganization(organizationId: string): Promise<Result> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Sign in again." };
  const admin = createAdminClient();
  const memberships = await membershipsOf(admin, user.userId);
  const target = memberships.find((m) => m.organizationId === organizationId);
  if (!target) return { ok: false, error: "You're not a member of that organization." };
  if (!target.isActive) return { ok: false, error: "Your account is deactivated in that organization." };
  // This session moves at once (the cookie); the account remembers it as the
  // organization to open on the next sign-in. Other devices stay put.
  await rememberOrganization(target.organizationId);
  await setActiveOrganization(admin, user.userId, target.organizationId, target.profileId);
  revalidatePath("/", "layout");
  redirect("/");
}

/** A signed-in person starts another organization and becomes its owner. */
export async function createOrganization(input: { name: string }): Promise<Result> {
  const [user, me, settings] = await Promise.all([getAuthUser(), getCurrentProfile(), getOrganizationSettings()]);
  if (!user) return { ok: false, error: "Sign in again." };
  const hits = rateLimit(`create-org:${user.userId}`, 5, 24 * 60 * 60_000);
  if (!hits.ok) return { ok: false, error: "That's enough new organizations for today." };
  const admin = createAdminClient();
  const created = await createOrganizationFor(admin, {
    userId: user.userId,
    name: typeof input.name === "string" ? input.name : "",
    fullName: me?.full_name ?? user.email ?? "Owner",
    timezone: settings.timezone,
  });
  if (!created.ok) return created;
  await rememberOrganization(created.created.organizationId);
  await setActiveOrganization(admin, user.userId, created.created.organizationId, created.created.profileId);
  revalidatePath("/", "layout");
  redirect("/");
}

/**
 * Deletes the active organization and everything in it: people (profiles),
 * reports, attendance, clients, invoices, files. Owners only, and the name
 * must be typed back. Accounts that belong to other organizations keep
 * those; an account whose only organization this was is left without one
 * (it can create a new one).
 */
export async function deleteOrganization(input: { confirmName: string }): Promise<Result> {
  const [user, me] = await Promise.all([getAuthUser(), getCurrentProfile()]);
  if (!user || !me?.organization_id) return { ok: false, error: "Sign in again." };
  if (me.role !== "owner") return { ok: false, error: "Only an owner can delete the organization." };
  const admin = createAdminClient();
  const { data: org } = await admin.from("organizations").select("id, name").eq("id", me.organization_id).maybeSingle();
  if (!org) return { ok: false, error: "Organization not found." };
  if ((input.confirmName ?? "").trim() !== (org.name as string).trim()) {
    return { ok: false, error: "Type the organization's name exactly to confirm." };
  }

  // Files in the bucket first (the records go with the rows).
  const { data: files } = await admin.from("files").select("id").eq("organization_id", org.id);
  const { removeFiles } = await import("@/lib/storage/files");
  await removeFiles(admin, (files ?? []).map((f) => f.id as string));

  // People first: profiles.organization_id is "on delete set null", and
  // everything personal hangs off profiles with cascade.
  const { data: people } = await admin.from("profiles").select("id, user_id").eq("organization_id", org.id);
  const { error: profilesError } = await admin.from("profiles").delete().eq("organization_id", org.id);
  if (profilesError) {
    console.error("[organizations] Could not delete the people:", profilesError.message);
    return { ok: false, error: "Couldn't delete the organization's people. Try again." };
  }
  const { error } = await admin.from("organizations").delete().eq("id", org.id);
  if (error) {
    console.error("[organizations] Could not delete:", error.message);
    return { ok: false, error: "Couldn't delete the organization. Try again." };
  }
  // Accounts whose only organization this was lose their session's claims
  // and land on "create your organization"; accounts with others move on.
  const { clearActiveOrganizationIf } = await import("@/lib/organizations/active");
  for (const person of people ?? []) {
    await clearActiveOrganizationIf(admin, person.user_id as string, org.id as string);
  }
  const remaining = await membershipsOf(admin, user.userId);
  const next = remaining.find((m) => m.isActive) ?? remaining[0];
  if (next) {
    await rememberOrganization(next.organizationId);
    await setActiveOrganization(admin, user.userId, next.organizationId, next.profileId);
  } else {
    await forgetOrganization();
  }
  revalidatePath("/", "layout");
  redirect(next ? "/" : "/organizations/new");
}
