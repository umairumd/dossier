import { sendMail } from "@/lib/email/mailer";
import { getSiteUrl } from "@/lib/helpers/site-url";
import { canRequestReset, RESET_LINK_MINUTES } from "@/lib/resets/state";
import { countRecentResets, createPasswordReset } from "@/lib/resets/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Someone typed their email into "Forgot password". Server only.
//
// Nothing here tells the caller whether the address has an account: the
// screen says the same thing either way. An account gets at most
// RESET_REQUESTS_PER_HOUR reset emails an hour, so the form cannot be used to
// flood someone's inbox or spend the email allowance. Earlier links keep
// working for their hour; all of them close when a new password is saved.

const EMAIL_PATTERN = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

export async function sendPasswordReset(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 320) return;

  try {
    const admin = createAdminClient();
    const { data: accountId, error: lookupError } = await admin.rpc("account_id_for_email", { p_email: email });
    if (lookupError) {
      // The password_resets migration has not been run yet: use Supabase's own reset email.
      await legacyReset(email);
      return;
    }
    if (!accountId) return;

    // An account can belong to several organizations: the reset is for the
    // account, carried by its first membership that is still active.
    const { data: person } = await admin
      .from("profiles")
      .select("id, full_name, organization_id")
      .eq("user_id", accountId as string)
      .eq("is_active", true)
      .is("archived_at", null)
      .not("organization_id", "is", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!person) return;

    const recent = await countRecentResets(admin, person.id as string);
    if (recent === null) {
      await legacyReset(email);
      return;
    }
    if (!canRequestReset(recent)) return;

    const code = await createPasswordReset(admin, person.id as string);
    if (!code) {
      await legacyReset(email);
      return;
    }
    const site = getSiteUrl().replace(/\/$/, "");
    await sendMail(
      "password_reset",
      { email, name: person.full_name as string | null, profileId: person.id as string },
      { link: `${site}/reset-password/confirm?token=${encodeURIComponent(code)}`, minutes: RESET_LINK_MINUTES },
      { organizationId: person.organization_id as string | null },
    );
  } catch (error) {
    console.error("[reset] Could not send a reset link:", error);
  }
}

async function legacyReset(email: string): Promise<void> {
  const supabase = await createClient();
  const site = getSiteUrl().replace(/\/$/, "");
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${site}/auth/confirm` });
  if (error) console.error("[reset] Supabase could not send the reset email:", error.message);
}
