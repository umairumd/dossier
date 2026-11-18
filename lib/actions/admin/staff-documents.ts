"use server";

import { revalidatePath } from "next/cache";
import { getActorLogContext } from "@/lib/helpers/activity-log";
import { getFile, removeFiles } from "@/lib/storage/files";
import { isStaffDocumentLabel } from "@/lib/storage/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/require-admin";

// Staff documents on a person's profile. Owners and admins only, checked
// here on every call as well as in lib/storage/owners.ts.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Result = { ok: true } | { ok: false; error: string };

async function adminOf(profileId: string) {
  let userId: string;
  try {
    userId = (await requireAdminUser()).id;
  } catch {
    return null;
  }
  if (!UUID.test(profileId)) return null;
  const admin = createAdminClient();
  const { orgId } = await getActorLogContext(userId);
  if (!orgId) return null;
  const { data: person } = await admin.from("profiles").select("organization_id").eq("id", profileId).maybeSingle();
  if (!person || person.organization_id !== orgId) return null;
  return { userId, orgId, admin };
}

/** Files that just finished uploading become this person's documents, with their label. */
export async function addStaffDocuments(profileId: string, fileIds: string[], label: string): Promise<Result> {
  const ctx = await adminOf(profileId);
  if (!ctx) return { ok: false, error: "Only owners and admins can add staff documents." };
  if (!isStaffDocumentLabel(label)) return { ok: false, error: "Choose what kind of document this is." };
  const ids = (Array.isArray(fileIds) ? fileIds : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, 20);
  if (ids.length === 0) return { ok: false, error: "No files to add." };

  // Only this person's own finished uploads for this profile are taken.
  const { data, error } = await ctx.admin
    .from("files")
    .update({ status: "attached", attached_at: new Date().toISOString(), label })
    .in("id", ids)
    .eq("uploaded_by", ctx.userId)
    .eq("organization_id", ctx.orgId)
    .eq("owner_type", "staff_document")
    .eq("owner_id", profileId)
    .eq("status", "uploaded")
    .select("id");
  if (error) return { ok: false, error: "Couldn't save the document. Try again." };
  if (!data || data.length === 0) return { ok: false, error: "The file didn't finish uploading. Try again." };
  revalidatePath(`/employees/${profileId}`);
  return { ok: true };
}

export async function removeStaffDocument(profileId: string, fileId: string): Promise<Result> {
  const ctx = await adminOf(profileId);
  if (!ctx) return { ok: false, error: "Only owners and admins can remove staff documents." };
  if (!UUID.test(fileId)) return { ok: false, error: "Document not found." };
  const file = await getFile(ctx.admin, fileId);
  if (!file || file.organizationId !== ctx.orgId || file.ownerType !== "staff_document" || file.ownerId !== profileId) {
    return { ok: false, error: "Document not found." };
  }
  await removeFiles(ctx.admin, [fileId]);
  revalidatePath(`/employees/${profileId}`);
  return { ok: true };
}
