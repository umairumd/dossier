import { createAdminClient } from "@/lib/supabase/admin";
import type { Profile } from "@/types/profile";
import { getFile, linkToOpen } from "./files";
import { fileOwner } from "./owners";

// "May this person open this file?" answered in one place, for the server
// action (lib/actions/files.ts) and for the stable address /api/files/<id>.
// Returns a short-lived link, or null: the caller never learns whether the
// file is missing or just not theirs.

export async function linkForViewer(
  me: Profile | null,
  fileId: string,
  mode: "view" | "download" = "view",
): Promise<string | null> {
  if (!me?.organization_id || !me.is_active) return null;
  const file = await getFile(createAdminClient(), fileId);
  if (!file || file.organizationId !== me.organization_id || file.status === "deleting") return null;

  // Their own upload that isn't attached yet (the preview while writing).
  const ownDraft = file.uploadedBy === me.id && file.status !== "attached";
  if (!ownDraft) {
    const owner = fileOwner(file.ownerType);
    if (!owner || file.status !== "attached") return null;
    if (!(await owner.canRead(me, file.ownerId))) return null;
  }
  return linkToOpen(file, mode);
}
