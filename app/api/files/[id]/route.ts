import { NextResponse } from "next/server";
import { linkForViewer } from "@/lib/storage/access";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

// A file's stable address: /api/files/<id>. The bucket is private and its
// links last minutes, so anything that is written down (a picture in a
// handbook page, a link on an announcement) points here instead. Each
// request checks the person may open the file, then sends them to a fresh
// link. Signed out, not allowed and not found all look the same: 404.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // ?download=1 saves the file instead of opening it.
  const mode = new URL(request.url).searchParams.get("download") ? "download" : "view";
  const url = UUID.test(id) ? await linkForViewer(await getCurrentProfile(), id, mode) : null;
  if (!url) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(null, {
    status: 302,
    headers: {
      Location: url,
      // The same person asking again within a few minutes reuses the link
      // (and the browser's copy of the file). Never shared between people.
      "Cache-Control": "private, max-age=240",
    },
  });
}
