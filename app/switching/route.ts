import { NextResponse } from "next/server";
import { ORG_COOKIE, ORG_COOKIE_OPTIONS, isOrganizationId } from "@/lib/organizations/session-org-shared";

export const dynamic = "force-dynamic";

// GET /switching?org=<id>: app/(app)/layout.tsx sends a session here when its
// organization no longer has this account. Points the session at the
// organization given (a preference only: the database and getAuthUser() use
// it only if the account belongs there), then goes home.
export async function GET(request: Request) {
  const response = NextResponse.redirect(new URL("/", request.url));
  const org = new URL(request.url).searchParams.get("org");
  if (isOrganizationId(org)) response.cookies.set(ORG_COOKIE, org, ORG_COOKIE_OPTIONS);
  else response.cookies.delete(ORG_COOKIE);
  return response;
}
