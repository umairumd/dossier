// The careers site hires for one organization: HIRING_ORGANIZATION_ID (see
// lib/hiring/public-server.ts). Only that organization gets links to it; any
// other organization on the platform would be handing out links to someone
// else's jobs. Server only.
import { careersBase } from "@/lib/hiring/links";

export function careersUrlFor(organizationId: string | null | undefined): string | null {
  const servedOrganization = (process.env.HIRING_ORGANIZATION_ID ?? "").trim();
  if (!organizationId || !servedOrganization || organizationId !== servedOrganization) return null;
  return careersBase();
}
