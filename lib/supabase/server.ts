import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { ORG_COOKIE, ORG_HEADER, isOrganizationId } from "@/lib/organizations/session-org-shared";

export async function createClient() {
  const cookieStore = await cookies();
  // The session's organization rides along to the database, where
  // current_organization_id() reads it (lib/organizations/session-org.ts).
  const organization = cookieStore.get(ORG_COOKIE)?.value;

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: isOrganizationId(organization) ? { headers: { [ORG_HEADER]: organization } } : undefined,
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component — a middleware refreshing the
            // session handles this instead, so it's safe to ignore here.
          }
        },
      },
    },
  );
}

// The signed-in person, verified once per request and shared by every query
// in the render (outside a render cache() does nothing). getClaims() checks
// the session token's signature locally when the project signs tokens with
// asymmetric keys, so it usually costs no network round trip.
//
// Multi-organization (Nov 2026): one account can hold a profile in several
// organizations. `id` is the PROFILE id in the active organization, which is
// what every table references (author_id, profile_id, …); `userId` is the
// account behind it (auth.users), needed only to talk to Supabase Auth. The
// active organization is the "active_org" claim in app_metadata, set when
// the person switches; without one, or when it names an organization the
// account no longer belongs to, the first organization joined.
export interface AuthUser {
  /** Profile id in the active organization (equal to userId in the first organization an account joined). */
  id: string;
  /** The account (auth.users) id. */
  userId: string;
  email: string | null;
}

// Both claims are written together by switchOrganization(); without them
// the first profile applies, whose id is the account id (handle_new_user).
export function activeClaims(claims: Record<string, unknown> | undefined): { org: string | null; profile: string | null } {
  const meta = (claims?.app_metadata ?? null) as { active_org?: unknown; active_profile?: unknown } | null;
  return {
    org: typeof meta?.active_org === "string" && meta.active_org ? meta.active_org : null,
    profile: typeof meta?.active_profile === "string" && meta.active_profile ? meta.active_profile : null,
  };
}

export const getAuthUser = cache(async (): Promise<AuthUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) return null;
  const email = typeof data.claims.email === "string" ? data.claims.email : null;
  const active = activeClaims(data.claims as Record<string, unknown>);

  // The session's own choice wins over the account's last-used one, but only
  // when the account really has a current profile there; the database makes
  // the same choice in current_organization_id(), so both agree.
  const requested = (await cookies()).get(ORG_COOKIE)?.value;
  if (isOrganizationId(requested) && requested !== active.org) {
    const { data: profile } = await createAdminClient()
      .from("profiles")
      .select("id")
      .eq("user_id", sub)
      .eq("organization_id", requested)
      .is("archived_at", null)
      .maybeSingle();
    if (profile) return { id: profile.id as string, userId: sub, email };
  }
  return { id: active.profile ?? sub, userId: sub, email };
});

/**
 * What the session's token says about two-step sign-in:
 *   aal2      this session has entered its authenticator code
 *   twoStep   the account has two-step sign-in turned on (set by the app in
 *             app_metadata when it is turned on or off; see lib/actions/mfa.ts)
 * Read from the token, so it costs no extra request.
 */
export const getAuthAssurance = cache(
  async (): Promise<{ aal2: boolean; twoStep: boolean } | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims?.sub) return null;
    const claims = data.claims as { aal?: string; app_metadata?: { two_step?: boolean } };
    return { aal2: claims.aal === "aal2", twoStep: claims.app_metadata?.two_step === true };
  },
);
