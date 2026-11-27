import { guardPublicToken, notFound } from "@/lib/security/public-token";
import { renderInvoicePdf } from "@/lib/exports/clients/render";
import { getInvoiceByToken } from "@/lib/supabase/queries/clients/public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /i/<token> — the invoice as a PDF, for the client who got the email.
// Drafts never open here; a voided or paid invoice still does, marked so.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const blocked = guardPublicToken(request, token);
  if (blocked) return blocked;
  const found = await getInvoiceByToken(token);
  if (!found) return notFound();
  return renderInvoicePdf(found.invoice, found.orgId, true);
}
