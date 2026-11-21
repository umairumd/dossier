import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadLink } from "@/lib/storage/r2";
import { isImageType } from "@/lib/storage/rules";

// A careers site picture (a logo), for anyone: it's shown on the public
// careers site, so no signature is needed. Only pictures that belong to the
// careers site of the organization it hires for are served; anything else
// is "not found". Answers with a short-lived link to the file.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  const orgId = (process.env.HIRING_ORGANIZATION_ID ?? "").trim();
  const missing = new NextResponse("Not found", { status: 404 });
  if (!UUID.test(fileId) || !UUID.test(orgId)) return missing;
  const { data } = await createAdminClient()
    .from("files")
    .select("object_key, name, content_type, owner_type, owner_id, organization_id, status")
    .eq("id", fileId)
    .maybeSingle();
  if (!data || data.owner_type !== "careers_site" || data.owner_id !== orgId || data.organization_id !== orgId || data.status !== "attached" || !isImageType(data.content_type as string)) {
    return missing;
  }
  const url = downloadLink(data.object_key as string, { name: data.name as string, contentType: data.content_type as string });
  if (!url) return missing;
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "public, max-age=300" } });
}
