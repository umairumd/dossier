"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createOrganizationFor } from "@/lib/organizations/create";
import { rememberOrganization } from "@/lib/organizations/session-org";
import { setActiveOrganization } from "@/lib/organizations/active";
import { rateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type SignUpResult = { error: string; field?: "name" | "email" | "password" | "organization" } | void;

/** Self-serve sign-up is open only when the deployment says so. */
export async function signupsOpen(): Promise<boolean> {
  return process.env.SIGNUPS_OPEN === "true";
}

/**
 * A new company: account + organization + owner, then signed in. The
 * account is created confirmed so the first session starts at once; the
 * email is what the invitation and password-reset flows already rely on.
 */
export async function signUp(formData: FormData): Promise<SignUpResult> {
  if (!(await signupsOpen())) return { error: "Sign-up is by invitation at the moment." };
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(formData.get("password") ?? "");
  const organization = String(formData.get("organization") ?? "").trim().slice(0, 80);
  // A field people don't see; bots fill it.
  if (String(formData.get("website") ?? "")) return { error: "Something went wrong. Please try again." };

  if (name.length < 2) return { error: "Enter your name.", field: "name" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address.", field: "email" };
  if (password.length < 8) return { error: "Use at least 8 characters.", field: "password" };
  if (organization.length < 2) return { error: "Enter your organization's name.", field: "organization" };

  const h = await headers();
  const address = h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const hits = rateLimit(`signup:${address}`, 5, 60 * 60_000);
  if (!hits.ok) return { error: "Too many sign-ups from this network. Try again later." };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error || !data.user) {
    if (error?.code === "email_exists" || error?.message?.toLowerCase().includes("already been registered")) {
      return { error: "An account with this email already exists. Sign in, then create the organization from your account menu.", field: "email" };
    }
    console.error("[signup] createUser failed:", error?.code, error?.message);
    return { error: "Couldn't create your account. Try again." };
  }

  const created = await createOrganizationFor(admin, { userId: data.user.id, name: organization, fullName: name, timezone: "UTC" });
  if (!created.ok) {
    // Leave no half account behind: they can sign up again.
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: created.error, field: "organization" };
  }
  await setActiveOrganization(admin, data.user.id, created.created.organizationId, created.created.profileId);
  await rememberOrganization(created.created.organizationId);

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) redirect("/login?message=Your account is ready. Sign in to continue.");
  revalidatePath("/", "layout");
  redirect("/");
}
