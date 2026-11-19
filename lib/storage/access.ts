import { createAdminClient } from "@/lib/supabase/admin";
import type { Profile } from "@/types/profile";
import { getFile, linkToOpen } from "./files";
import { downloadLink } from "./r2";
import { previewKey } from "./rules";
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
  if (
    !file ||
    file.organizationId !== me.organization_id ||
    file.status === "deleting"
  )
    return null;

  // Their own upload that isn't attached yet (the preview while writing).
  const ownDraft = file.uploadedBy === me.id && file.status !== "attached";
  if (!ownDraft) {
    const owner = fileOwner(file.ownerType);
    if (!owner || file.status !== "attached") return null;
    if (!(await owner.canRead(me, file.ownerId))) return null;
  }
  return linkToOpen(file, mode);
}

export interface FileLinks {
  url: string;
  /** The small preview, for pictures that have one. */
  previewUrl: string | null;
}

/**
 * Links for several files in one go, for a page that shows them: one trip
 * to the database for the files, and one permission check per thing they
 * belong to (a report's five files are checked once). Files the person may
 * not open are left out.
 */
export async function linksForViewer(
  me: Profile | null,
  fileIds: string[],
): Promise<Record<string, FileLinks>> {
  const links: Record<string, FileLinks> = {};
  if (!me?.organization_id || !me.is_active || fileIds.length === 0)
    return links;
  const { data } = await createAdminClient()
    .from("files")
    .select(
      "id, organization_id, owner_type, owner_id, status, uploaded_by, object_key, name, content_type, has_preview",
    )
    .in("id", fileIds.slice(0, 50));

  const allowed = new Map<string, Promise<boolean>>();
  const mayRead = (ownerType: string, ownerId: string | null) => {
    const key = `${ownerType}:${ownerId}`;
    if (!allowed.has(key)) {
      const owner = fileOwner(ownerType);
      allowed.set(
        key,
        owner ? owner.canRead(me, ownerId) : Promise.resolve(false),
      );
    }
    return allowed.get(key)!;
  };

  await Promise.all(
    (data ?? []).map(async (row) => {
      if (
        row.organization_id !== me.organization_id ||
        row.status === "deleting"
      )
        return;
      const ownDraft = row.uploaded_by === me.id && row.status !== "attached";
      if (
        !ownDraft &&
        (row.status !== "attached" ||
          !(await mayRead(
            row.owner_type as string,
            row.owner_id as string | null,
          )))
      ) {
        return;
      }
      const url = linkToOpen({
        objectKey: row.object_key as string,
        name: row.name as string,
        contentType: row.content_type as string,
      });
      if (!url) return;
      links[row.id as string] = {
        url,
        previewUrl: row.has_preview
          ? downloadLink(previewKey(row.object_key as string), {
              name: "preview.webp",
              contentType: "image/webp",
            })
          : null,
      };
    }),
  );
  return links;
}
