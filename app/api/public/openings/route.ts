import { signedBody, reply } from "@/lib/hiring/public-route";
import { listPublicOpenings } from "@/lib/hiring/public-server";

// Careers site -> Dossier: the openings taking applications and their
// questions. Signed by the careers site's server; never read applicants.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const signed = await signedBody(request, "/api/public/openings");
  if (!signed.ok) return signed.response;
  return reply(await listPublicOpenings());
}
