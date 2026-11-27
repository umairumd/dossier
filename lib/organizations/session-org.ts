// The organization this browser session acts in. An httpOnly cookie, sent
// to the database on every request as the x-dossier-org header
// (lib/supabase/server.ts) and read by getAuthUser(). It is only a
// preference: the database and getAuthUser() both match it against the
// account's own memberships and ignore it otherwise. Per session, so
// switching on one device leaves the others where they are, and no token
// refresh is involved. Server only.
import { cookies } from "next/headers";
import { ORG_COOKIE, ORG_COOKIE_OPTIONS, isOrganizationId } from "@/lib/organizations/session-org-shared";

export { ORG_COOKIE, ORG_HEADER, ORG_COOKIE_OPTIONS, isOrganizationId } from "@/lib/organizations/session-org-shared";

/** The session's chosen organization, if it has one. Readable anywhere on the server. */
export async function requestedOrganization(): Promise<string | null> {
  const value = (await cookies()).get(ORG_COOKIE)?.value;
  return isOrganizationId(value) ? value : null;
}

/** Server actions and route handlers only (cookies cannot be set while rendering). */
export async function rememberOrganization(organizationId: string): Promise<void> {
  if (!isOrganizationId(organizationId)) return;
  (await cookies()).set(ORG_COOKIE, organizationId, ORG_COOKIE_OPTIONS);
}

/** Server actions and route handlers only. */
export async function forgetOrganization(): Promise<void> {
  (await cookies()).delete(ORG_COOKIE);
}
