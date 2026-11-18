import { NextResponse } from "next/server";
import { warnAboutStorage } from "@/lib/storage/alerts";
import { runSafetyCopy } from "@/lib/storage/backup";
import { cleanUpStorage } from "@/lib/storage/files";
import { sendTaskReminders } from "@/lib/tasks/reminders";
import { createAdminClient } from "@/lib/supabase/admin";

// The safety copy reads every table; give the nightly run room to finish.
export const maxDuration = 60;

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
  // Last, so nothing above waits for it: tonight's copy of the database.
  const copy = await runSafetyCopy(createAdminClient());
  return NextResponse.json({
    ok: true,
    results,
    storage,
    storageWarnings: warned,
    safetyCopy: copy ? { complete: copy.complete, tables: copy.tables.length, bytes: copy.totalBytes } : null,
  });
}

export async function GET(request: Request) {
  return handle(request);
}
