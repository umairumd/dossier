import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ORG_COOKIE, ORG_COOKIE_OPTIONS, isOrganizationId } from "@/lib/organizations/session-org-shared";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Skip session handling for password reset / email confirm exchange —
  // auth/confirm route handler must consume token_hash or code itself.
  const isResetWithCode =
    request.nextUrl.pathname.startsWith("/reset-password") &&
    request.nextUrl.searchParams.has("code");

  const isAuthConfirmExchange =
    request.nextUrl.pathname.startsWith("/auth/confirm") &&
    (request.nextUrl.searchParams.has("code") ||
      request.nextUrl.searchParams.has("token_hash"));

  if (isResetWithCode || isAuthConfirmExchange) {
    return supabaseResponse;
  }

  // The careers site's endpoints: no session at all. They check their own
  // signature (lib/hiring/public-route.ts) and never read applicant data.
  if (request.nextUrl.pathname.startsWith("/api/public/")) {
    return NextResponse.next({ request });
  }
  // Invoices and documents sent to clients: a PDF behind an unguessable token
  // (24 random bytes), no session. app/i/[token] and app/d/[token].
  if (/^\/(i|d)\/[0-9a-f]{48}$/.test(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }

  // Refreshes the auth token if expired (required by the Supabase SSR setup).
  // getClaims() verifies the token locally when the project uses asymmetric
  // signing keys, so most requests skip a round trip to the auth server.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  const isLoginRoute = request.nextUrl.pathname.startsWith("/login") || request.nextUrl.pathname.startsWith("/signup");
  const isForgotPasswordRoute =
    request.nextUrl.pathname.startsWith("/forgot-password");
  const isResetPasswordRoute =
    request.nextUrl.pathname.startsWith("/reset-password");
  const isAuthConfirmRoute =
    request.nextUrl.pathname.startsWith("/auth/confirm");
  // The invitation landing page: reached signed out, with a one-time token.
  const isAcceptInviteRoute =
    request.nextUrl.pathname.startsWith("/accept-invite");
  // Cron routes authenticate via CRON_SECRET, not a user session.
  const isCronRoute = request.nextUrl.pathname.startsWith("/api/cron/");

  if (
    !user &&
    !isLoginRoute &&
    !isForgotPasswordRoute &&
    !isResetPasswordRoute &&
    !isAuthConfirmRoute &&
    !isAcceptInviteRoute &&
    !isCronRoute
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Two-step sign-in: an account that has it on, on a session that has only
  // given its password, goes to /mfa for the code before anything else. This
  // covers pages, server actions and API routes alike. (The database refuses
  // such a session too; see the two_step_sign_in migration.)
  const claims = (claimsData?.claims ?? {}) as { aal?: string; app_metadata?: { two_step?: boolean; active_org?: string } };
  const needsCode = Boolean(user) && claims.app_metadata?.two_step === true && claims.aal !== "aal2";
  const isMfaRoute = request.nextUrl.pathname.startsWith("/mfa");
  if (needsCode && !isMfaRoute && !isCronRoute && !isAuthConfirmRoute) {
    const url = request.nextUrl.clone();
    const next = request.method === "GET" ? `${request.nextUrl.pathname}${request.nextUrl.search}` : "/";
    url.pathname = "/mfa";
    url.search = "";
    if (next !== "/" && !next.startsWith("/login")) url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }

  if (user && isLoginRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // Pin this session to the organization it signed in to, so a switch on
  // another device (which updates the account's last-used organization)
  // does not move this one. lib/organizations/session-org.ts.
  if (user && !isOrganizationId(request.cookies.get(ORG_COOKIE)?.value) && isOrganizationId(claims.app_metadata?.active_org)) {
    supabaseResponse.cookies.set(ORG_COOKIE, claims.app_metadata.active_org, ORG_COOKIE_OPTIONS);
  }

  return supabaseResponse;
}
