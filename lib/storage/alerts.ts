import { sendMailToPeople } from "@/lib/email/mailer";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStorageUsage } from "./files";
import { isStorageConfigured } from "./r2";
import { formatBytes, percentUsed, storageLevel } from "./rules";

// Tells the owners when file storage is running out: at 80%, at 95% and
// when it is full. Runs nightly with the clean-up. The email itself is only
// ever sent once a month per level (its dedupe key), so this can run every
// night without repeating itself. Never throws.

type AdminClient = ReturnType<typeof createAdminClient>;

export async function warnAboutStorage(
  admin: AdminClient,
  organizationIds: string[],
): Promise<number> {
  if (!isStorageConfigured()) return 0;
  let warned = 0;
  for (const organizationId of organizationIds) {
    try {
      const usage = await getStorageUsage(admin, organizationId);
      if (!usage) continue;
      const level = storageLevel(usage.usedBytes, usage.limitBytes);
      if (level === "ok") continue;

      const { data: owners } = await admin
        .from("profiles")
        .select("id, full_name")
        .eq("organization_id", organizationId)
        .eq("role", "owner")
        .eq("is_active", true);
      if (!owners || owners.length === 0) continue;

      const result = await sendMailToPeople(
        "storage_warning",
        owners.map((owner) => ({
          id: owner.id as string,
          full_name: owner.full_name as string | null,
        })),
        {
          level,
          percent: percentUsed(usage.usedBytes, usage.limitBytes),
          used: formatBytes(usage.usedBytes),
          limit: formatBytes(usage.limitBytes),
          month: new Date().toISOString().slice(0, 7),
        },
        { organizationId },
      );
      warned += result.sent;
    } catch (error) {
      console.error("[storage] Could not send the storage warning:", error);
    }
  }
  return warned;
}
