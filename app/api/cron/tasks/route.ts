import { NextResponse } from "next/server";
import { warnAboutStorage } from "@/lib/storage/alerts";
import { cleanUpStorage } from "@/lib/storage/files";
import { sendTaskReminders } from "@/lib/tasks/reminders";
import { createAdminClient } from "@/lib/supabase/admin";

function authorize(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(request: Request): Promise<NextResponse> {
  if (!authorize(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data: orgs, error } = await createAdminClient().from("organizations").select("id");
  if (error) {
    console.error("[cron/tasks] Failed to load organizations:", error);
    return NextResponse.json({ error: "Failed to load organizations" }, { status: 500 });
  }
  const results = [];
  for (const org of orgs ?? []) {
    results.push(await sendTaskReminders(org.id));
  }
  // The same nightly run tidies file storage: uploads nobody attached and
  // deletes that could not reach the bucket. Does nothing until R2 is set up.
  const storage = await cleanUpStorage(createAdminClient());
  // After the tidy-up, so the owners are only told about space that is really in use.
  const warned = await warnAboutStorage(createAdminClient(), (orgs ?? []).map((org) => org.id as string));
  return NextResponse.json({ ok: true, results, storage, storageWarnings: warned });
}

export async function GET(request: Request) {
  return handle(request);
}
