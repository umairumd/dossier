import { gzipSync } from "node:zlib";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  deleteObject,
  getObjectText,
  isStorageConfigured,
  putObject,
} from "./r2";

// The nightly safety copy: every table in the database, written to the
// bucket as one compressed JSON file per table, under backups/<date>/.
// Thirty days are kept. It is a second copy of the data in another company's
// building, for the day something is deleted by mistake or Supabase has a
// problem. It is not a one-click restore: putting data back is done by hand
// from these files.
//
// Not in the copy: sign-in accounts (emails and passwords live in
// Supabase's own auth tables) and the files in the bucket themselves.
// Never throws.

type AdminClient = ReturnType<typeof createAdminClient>;

export const BACKUP_KEEP_DAYS = 30;
const SLICE = 2000;
/** Stops before the cron job's time runs out; the manifest says if it did. */
const TIME_BUDGET_MS = 40_000;
/** Logs that are rebuilt daily and would only make the copy bigger. */
const SKIP_TABLES = new Set(["email_log", "system_events", "link_previews"]);

export interface BackupManifest {
  date: string;
  finishedAt: string;
  complete: boolean;
  tables: { name: string; rows: number; bytes: number }[];
  totalBytes: number;
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const folder = (day: string) => `backups/${day}`;

export async function runSafetyCopy(
  admin: AdminClient,
  now = new Date(),
): Promise<BackupManifest | null> {
  if (!isStorageConfigured()) return null;
  try {
    const started = Date.now();
    const day = dayKey(now);
    const { data: listed, error } = await admin.rpc("backup_tables");
    // Until the safety-copy migration is run there is nothing to read with.
    if (error) return null;
    const names = ((listed ?? []) as { table_name: string }[])
      .map((row) => row.table_name)
      .filter((name) => !SKIP_TABLES.has(name));

    const manifest: BackupManifest = {
      date: day,
      finishedAt: "",
      complete: true,
      tables: [],
      totalBytes: 0,
    };
    for (const name of names) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        manifest.complete = false;
        break;
      }
      const rows: unknown[] = [];
      for (let offset = 0; ; offset += SLICE) {
        const { data, error: sliceError } = await admin.rpc("backup_rows", {
          p_table: name,
          p_offset: offset,
          p_limit: SLICE,
        });
        if (sliceError) {
          manifest.complete = false;
          break;
        }
        const slice = (data ?? []) as unknown[];
        rows.push(...slice);
        if (slice.length < SLICE || Date.now() - started > TIME_BUDGET_MS) {
          if (slice.length === SLICE) manifest.complete = false;
          break;
        }
      }
      const body = gzipSync(JSON.stringify(rows));
      if (
        await putObject(
          `${folder(day)}/${name}.json.gz`,
          body,
          "application/gzip",
        )
      ) {
        manifest.tables.push({
          name,
          rows: rows.length,
          bytes: body.byteLength,
        });
        manifest.totalBytes += body.byteLength;
      } else {
        manifest.complete = false;
      }
    }
    manifest.finishedAt = new Date().toISOString();
    await putObject(
      `${folder(day)}/manifest.json`,
      JSON.stringify(manifest, null, 2),
      "application/json",
    );

    // Copies past the keeping period go. A few days are swept each night so
    // a night the job did not run leaves nothing behind.
    for (
      let age = BACKUP_KEEP_DAYS + 1;
      age <= BACKUP_KEEP_DAYS + 3;
      age += 1
    ) {
      const old = dayKey(new Date(now.getTime() - age * 24 * 60 * 60 * 1000));
      const previous = await readManifest(old);
      if (!previous) continue;
      await Promise.all(
        previous.tables.map((table) =>
          deleteObject(`${folder(old)}/${table.name}.json.gz`),
        ),
      );
      await deleteObject(`${folder(old)}/manifest.json`);
    }
    return manifest;
  } catch (error) {
    console.error("[storage] The safety copy failed:", error);
    return null;
  }
}

async function readManifest(day: string): Promise<BackupManifest | null> {
  const text = await getObjectText(`${folder(day)}/manifest.json`);
  if (!text) return null;
  try {
    return JSON.parse(text) as BackupManifest;
  } catch {
    return null;
  }
}

/** The most recent safety copy from the last few days, for the Files page. */
export async function latestSafetyCopy(
  now = new Date(),
): Promise<BackupManifest | null> {
  if (!isStorageConfigured()) return null;
  for (let age = 0; age <= 3; age += 1) {
    const manifest = await readManifest(
      dayKey(new Date(now.getTime() - age * 24 * 60 * 60 * 1000)),
    );
    if (manifest) return manifest;
  }
  return null;
}
