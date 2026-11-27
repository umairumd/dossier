"use server";

import { forgetOrganization } from "@/lib/organizations/session-org";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendMail } from "@/lib/email/mailer";
import { continuePasswordReset } from "@/lib/resets/continue";
import { sendPasswordReset } from "@/lib/resets/request";
import { closePasswordResetsFor, isResetCode } from "@/lib/resets/tokens";
import { createNotification } from "@/lib/notifications/create";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { acceptInvitation } from "@/lib/invites/accept";
import { completeInvitationsFor, isInviteCode } from "@/lib/invites/tokens";
import { friendlyAuthErrorMessage } from "@/lib/helpers/auth-error-messages";
import {
  ensureLeaveBalanceRecord,
  firstOfMonthContaining,
} from "@/lib/helpers/leave-balance";
import { logActivity } from "@/lib/helpers/activity-log";

export async function login(
  formData: FormData,
): Promise<{ error: string } | void> {
  const email = formData.get("email");
  const password = formData.get("password");

  if (typeof email !== "string" || typeof password !== "string") {
    return { error: "Something went wrong. Please try again." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: friendlyAuthErrorMessage(error.message) };
  }
  // A choice left by an earlier account on this browser does not carry over:
  // the next request pins the organization this account signed in to.
  await forgetOrganization();

  revalidatePath("/", "layout");
  redirect("/");
}

const INVITE_TOKEN = /^[A-Za-z0-9_-]{16,200}$/;

/**
 * Spends an invitation link's one-time token and starts the session. Called
 * only from the Continue button on /accept-invite, never by opening the
 * link, so link previews and mail scanners can't use the token up.
 */
export async function acceptInvite(formData: FormData): Promise<void> {
  const token = formData.get("token");
  if (typeof token !== "string" || !INVITE_TOKEN.test(token)) {
    redirect("/accept-invite?error=1");
  }

  // Dossier's own invitation code: good until setup is finished, so this can
  // be pressed again (see lib/invites/accept.ts).
  if (isInviteCode(token)) {
    const outcome = await acceptInvitation(token);
    if (!outcome.ok) {
      // The page works out expired / cancelled / finished from the link
      // itself; only the two outcomes it cannot see are passed along.
      const why = outcome.reason === "busy" || outcome.reason === "failed" ? `&error=${outcome.reason}` : "";
      redirect(`/accept-invite?token=${encodeURIComponent(token)}${why}`);
    }
    revalidatePath("/", "layout");
    // An account that already exists joins the new organization with nothing
    // to set up; a new account chooses its password first.
    redirect(outcome.joinedExistingAccount ? "/" : "/onboarding");
  }

  // A link sent before invitations had their own codes: a Supabase one-time
  // token, spent here.

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: token });
  if (error) {
    redirect("/accept-invite?error=1");
  }

  revalidatePath("/", "layout");
  redirect("/onboarding");
}

/**
 * "Forgot password": emails a reset link if the address has an account. The
 * answer is the same either way, and the work happens after the response, so
 * neither the reply nor how long it takes says whether the account exists.
 */
export async function requestPasswordReset(formData: FormData): Promise<void> {
  const email = formData.get("email");
  if (typeof email !== "string" || !email.trim()) return;
  after(() => sendPasswordReset(email));
}

/**
 * The Continue button on /reset-password/confirm: starts the session so the
 * person can choose a new password. Never run by opening the link, so link
 * previews and mail scanners can't get in the way. A Dossier reset link is
 * not used up here; it closes when the new password is saved.
 */
export async function confirmPasswordReset(formData: FormData): Promise<void> {
  const failed = `/reset-password?error=${encodeURIComponent("This link has expired or has already been used. Request a new one to continue.")}`;
  const token = formData.get("token");
  if (typeof token !== "string" || !INVITE_TOKEN.test(token)) {
    redirect(failed);
  }

  if (isResetCode(token)) {
    const outcome = await continuePasswordReset(token);
    if (!outcome.ok) {
      // The page works out used / expired from the link itself; only the two
      // outcomes it cannot see are passed along.
      const why = outcome.reason === "busy" || outcome.reason === "failed" ? `&error=${outcome.reason}` : "";
      redirect(`/reset-password/confirm?token=${encodeURIComponent(token)}${why}`);
    }
    revalidatePath("/", "layout");
    redirect("/reset-password");
  }

  // A link sent before resets had their own codes: a Supabase one-time
  // token, spent here.
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: token });
  if (error) {
    redirect(failed);
  }

  revalidatePath("/", "layout");
  redirect("/reset-password");
}

const MIN_PASSWORD_LENGTH = 8;

type PasswordResult = { success: boolean; error?: string };

/**
 * Sets a new password for the signed-in person. Whichever way it was
 * changed, every reset link they still have is closed and they are told by
 * email, so a change they didn't make doesn't go unnoticed.
 */
async function applyNewPassword(password: string, expiredMessage: string): Promise<PasswordResult> {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return { success: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password.length > 200) {
    return { success: false, error: "That password is too long." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, error: expiredMessage };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const reason = error.message.toLowerCase();
    if (reason.includes("different from the old")) {
      return { success: false, error: "Your new password must be different from your current one." };
    }
    if (reason.includes("weak") || reason.includes("should contain") || reason.includes("at least")) {
      return { success: false, error: "This password is too easy to guess. Choose a longer or less common one." };
    }
    if (reason.includes("reauthenticat") || reason.includes("aal2")) {
      return { success: false, error: "For your security, sign out and sign in again before changing your password." };
    }
    return { success: false, error: friendlyAuthErrorMessage(error.message) };
  }

  try {
    const admin = createAdminClient();
    await closePasswordResetsFor(admin, user.id);
    if (user.email) {
      const { data: person } = await admin
        .from("profiles")
        .select("full_name, organization_id")
        .eq("id", user.id)
        .maybeSingle();
      const recipient = { email: user.email, name: person?.full_name ?? null, profileId: user.id };
      const organizationId = (person?.organization_id as string | null | undefined) ?? null;
      after(() => sendMail("password_changed", recipient, {}, { organizationId }));
    }
  } catch (closeError) {
    console.error("[password] Could not close reset links or send the notice:", closeError);
  }
  return { success: true };
}

/**
 * Saves the new password at the end of a reset. This is what uses a reset
 * link up. Every device is signed out, so they sign in again with it.
 */
export async function finishPasswordReset(password: string): Promise<PasswordResult> {
  const result = await applyNewPassword(password, "Your session has expired. Request a new reset link to continue.");
  if (!result.success) return result;
  const supabase = await createClient();
  await supabase.auth.signOut();
  return { success: true };
}

/**
 * Settings > Password. This device stays signed in; every other device is
 * signed out.
 */
export async function changeMyPassword(password: string): Promise<PasswordResult> {
  const result = await applyNewPassword(password, "Your session has expired. Sign in again and retry.");
  if (!result.success) return result;
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) console.error("[password] Could not sign out other devices:", error.message);
  return { success: true };
}

export async function markOnboarded(): Promise<{
  success: boolean;
  error?: string;
}> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ has_onboarded: true })
    .eq("id", user.id);

  if (error) {
    return { success: false, error: "Failed to complete onboarding." };
  }

  // When they joined: reports are expected from the day after (see
  // lib/reports/join-day.ts). Set by the server, once; people cannot change
  // this column themselves.
  try {
    const { error: joinedError } = await createAdminClient()
      .from("profiles")
      .update({ onboarded_at: new Date().toISOString() })
      .eq("id", user.id)
      .is("onboarded_at", null);
    if (joinedError) console.error("[onboarding] Could not record the join time:", joinedError.message);
  } catch (joinedError) {
    console.error("[onboarding] Could not record the join time:", joinedError);
  }

  // Their invitation links have done their job. (The links already stop
  // working once has_onboarded is true; this records when.)
  try {
    await completeInvitationsFor(createAdminClient(), user.id);
  } catch (closeError) {
    console.error("[invite] Could not close links after onboarding:", closeError);
  }

  // Leave balance init is secondary — never fail onboarding.
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("organization_id, created_at, contract_start, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.organization_id) {
      const adminClient = createAdminClient();
      const contractStart =
        profile.contract_start?.slice(0, 10) ??
        firstOfMonthContaining(profile.created_at);
      if (!profile.contract_start) {
        await adminClient
          .from("profiles")
          .update({ contract_start: contractStart })
          .eq("id", user.id);
      }
      const result = await ensureLeaveBalanceRecord(
        adminClient,
        user.id,
        profile.organization_id,
        contractStart,
      );
      if (!result.success) {
        console.error("Failed to initialize leave balance:", result.error);
      }

      const { data: admins } = await adminClient
        .from("profiles")
        .select("id")
        .eq("organization_id", profile.organization_id)
        .in("role", ["owner", "admin"]);

      // An admin-role user finishing their own onboarding shouldn't notify
      // themselves.
      await Promise.all(
        (admins ?? [])
          .filter((admin) => admin.id !== user.id)
          .map((admin) =>
            createNotification({
              orgId: profile.organization_id,
              profileId: admin.id,
              type: "employee_onboarded",
              title: `${profile.full_name?.trim() || "A new employee"} has completed onboarding`,
              entityType: "employee",
              entityId: user.id,
            }),
          ),
      );

      void logActivity({
        orgId: profile.organization_id,
        eventType: "employee_onboarded",
        actorId: user.id,
        actorName: profile.full_name ?? undefined,
        targetId: user.id,
        targetName: profile.full_name ?? undefined,
        entityType: "employee",
        entityId: user.id,
        entityName: profile.full_name ?? undefined,
      });
    }
  } catch (leaveError) {
    console.error("Failed to initialize leave balance:", leaveError);
  }

  return { success: true };
}

export async function logout() {
  const supabase = await createClient();
  // This device only. Supabase's default is every device on the account.
  await supabase.auth.signOut({ scope: "local" });
  await forgetOrganization();
  redirect("/login");
}
