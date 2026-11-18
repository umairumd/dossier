import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import { isStorageConfigured } from "@/lib/storage/r2";

// A person's staff documents (contracts, IDs ...), for owners and admins
// only. Read with the service role after that check: nobody signed in can
// read the files table directly, and nobody else gets this at all.

export interface StaffDocument {
  id: string;
  name: string;
  /** "Contract", "ID" ... */
  label: string;
  contentType: string;
  sizeBytes: number;
  addedBy: string | null;
  createdAt: string;
}

export interface StaffDocuments {
  /** False until storage is connected and the label migration is run. */
  available: boolean;
  documents: StaffDocument[];
}

export async function getStaffDocuments(profileId: string): Promise<StaffDocuments> {
  await requireAdminUser();
  const me = await getCurrentProfile();
  const unavailable: StaffDocuments = { available: false, documents: [] };
  if (!me?.organization_id || !isStorageConfigured()) return unavailable;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("files")
    .select("id, name, label, content_type, size_bytes, uploaded_by, created_at")
    .eq("organization_id", me.organization_id)
    .eq("owner_type", "staff_document")
    .eq("owner_id", profileId)
    .eq("status", "attached")
    .order("created_at", { ascending: false });
  if (error) return unavailable;

  const uploaderIds = [...new Set((data ?? []).map((row) => row.uploaded_by as string | null).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const { data: people } = await admin.from("profiles").select("id, full_name").in("id", uploaderIds);
    for (const person of people ?? []) {
      if (person.full_name) names.set(person.id as string, person.full_name as string);
    }
  }
  return {
    available: true,
    documents: (data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      label: (row.label as string | null) ?? "Other",
      contentType: row.content_type as string,
      sizeBytes: Number(row.size_bytes),
      addedBy: row.uploaded_by ? (names.get(row.uploaded_by as string) ?? null) : null,
      createdAt: row.created_at as string,
    })),
  };
}
