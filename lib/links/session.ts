import type { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Starts a session for an account whose link has just been checked. Server
// only: the caller must already have proved who the person is (the code in
// their invitation or reset link).
//
// The server asks Supabase for a one-time sign-in token and uses it straight
// away, in the same request. The token never leaves the server and lives for
// a moment, so nothing can expire it, replace it or spend it first.

type AdminClient = ReturnType<typeof createAdminClient>;

export async function startSessionFor(
  admin: AdminClient,
  profileId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // The link names a profile; the session belongs to the account behind it.
  const { data: profile } = await admin.from("profiles").select("user_id").eq("id", profileId).maybeSingle();
  const userId = (profile?.user_id as string | undefined) ?? profileId;
  const { data: account, error: accountError } = await admin.auth.admin.getUserById(userId);
  const email = account?.user?.email;
  if (accountError || !email) {
    return { ok: false, error: accountError?.message ?? "The account has no email address" };
  }

  // Two kinds of one-time token can start a session. Try the plain sign-in
  // link first and fall back to the recovery link, in case the project has
  // one of them turned off.
  const supabase = await createClient();
  let lastError = "Could not start the session";
  for (const type of ["magiclink", "recovery"] as const) {
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type, email });
    const tokenHash = link?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      lastError = linkError?.message ?? "Supabase returned no token";
      continue;
    }
    const { error: verifyError } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!verifyError) return { ok: true };
    lastError = verifyError.message;
  }
  return { ok: false, error: lastError };
}
