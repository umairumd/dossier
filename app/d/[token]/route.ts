import { guardPublicToken, notFound } from "@/lib/security/public-token";
import { renderDocumentPdf } from "@/lib/exports/clients/render";
import { getDocumentByToken } from "@/lib/supabase/queries/clients/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /d/<token> — a proposal or agreement as a PDF, for the client who got
// the email. Always the latest saved version.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const blocked = guardPublicToken(request, token);
  if (blocked) return blocked;
  const found = await getDocumentByToken(token);
  if (!found) return notFound();
  return renderDocumentPdf(found.document, found.orgId, true);
}
