// Making an organization: the row, its settings and its first owner. Used by
// sign-up (a new account's first organization) and by "Create organization"
// (an existing account's next one). Server only.
import { randomUUID } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";
import { ensureLeaveBalanceRecord, firstOfMonthContaining } from "@/lib/helpers/leave-balance";

type AdminClient = ReturnType<typeof createAdminClient>;

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "org";
}

async function freeSlug(admin: AdminClient, wanted: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? wanted : `${wanted}-${Math.random().toString(36).slice(2, 6)}`;
    const { data } = await admin.from("organizations").select("id").eq("slug", candidate).maybeSingle();
    if (!data) return candidate;
  }
  return `${wanted}-${randomUUID().slice(0, 8)}`;
}

/** An organization nobody owns is a stray: remove it (settings cascade). */
async function discard(admin: AdminClient, organizationId: string): Promise<void> {
  await admin.from("organizations").delete().eq("id", organizationId);
}

/**
 * A new organization starts with one default report template, so its people
 * can write reports on day one (without one they see "Template not
 * configured"). Owners edit it under Organization → Report templates.
 */
async function seedReportTemplate(admin: AdminClient, organizationId: string, ownerProfileId: string): Promise<void> {
  const { data: template, error } = await admin
    .from("report_templates")
    .insert({
      organization_id: organizationId,
      name: "Daily report",
      description: "Used by everyone without a template of their own or their department's.",
      is_default: true,
      created_by: ownerProfileId,
    })
    .select("id")
    .single();
  if (error || !template) {
    console.error("[organizations] Could not create the default report template:", error?.message);
    return;
  }
  const { error: fieldsError } = await admin.from("template_fields").insert([
    { template_id: template.id, key: "content", label: "Accomplishments", placeholder: "What did you work on today?", field_type: "textarea", is_required: true, is_preview: true, field_order: 0 },
    { template_id: template.id, key: "blockers", label: "Blockers", placeholder: "Anything in your way?", field_type: "textarea", is_required: false, is_preview: false, field_order: 1 },
    { template_id: template.id, key: "additional_notes", label: "Tomorrow's plan", placeholder: "What are you planning for tomorrow?", field_type: "textarea", is_required: false, is_preview: false, field_order: 2 },
  ]);
  if (fieldsError) console.error("[organizations] Could not add the default template's fields:", fieldsError.message);
}

export interface CreatedOrganization {
  organizationId: string;
  profileId: string;
}

/**
 * Creates the organization and makes `userId` its owner. When the account
 * already has a profile with no organization (a fresh sign-up: the signup
 * trigger made one), that profile becomes the owner; otherwise a new
 * profile is added beside the account's existing memberships.
 */
export async function createOrganizationFor(
  admin: AdminClient,
  input: { userId: string; name: string; fullName: string; timezone: string },
): Promise<{ ok: true; created: CreatedOrganization } | { ok: false; error: string }> {
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) return { ok: false, error: "Give the organization a name." };
  const slug = await freeSlug(admin, slugify(name));

  const { data: org, error: orgError } = await admin
    .from("organizations")
    .insert({ name, slug, created_by: input.userId })
    .select("id")
    .single();
  if (orgError || !org) {
    console.error("[organizations] Could not create:", orgError?.message);
    return { ok: false, error: "Couldn't create the organization. Try again." };
  }
  const organizationId = org.id as string;

  const { error: settingsError } = await admin.from("organization_settings").insert({
    organization_id: organizationId,
    org_name: name,
    timezone: input.timezone || "UTC",
  });
  if (settingsError) console.error("[organizations] Could not create settings:", settingsError.message);

  const today = new Date().toISOString().slice(0, 10);
  const contractStart = firstOfMonthContaining(today);
  const { data: blank } = await admin
    .from("profiles")
    .select("id")
    .eq("user_id", input.userId)
    .is("organization_id", null)
    .maybeSingle();

  let profileId: string;
  if (blank) {
    profileId = blank.id as string;
    const { error } = await admin
      .from("profiles")
      .update({ organization_id: organizationId, role: "owner", full_name: input.fullName, has_onboarded: true, onboarded_at: new Date().toISOString(), contract_start: contractStart })
      .eq("id", profileId);
    if (error) {
      console.error("[organizations] Could not claim the blank profile:", error.message);
      await discard(admin, organizationId);
      return { ok: false, error: "Couldn't set up your profile. Try again." };
    }
  } else {
    profileId = randomUUID();
    const { error } = await admin.from("profiles").insert({
      id: profileId,
      user_id: input.userId,
      organization_id: organizationId,
      role: "owner",
      full_name: input.fullName,
      has_onboarded: true,
      onboarded_at: new Date().toISOString(),
      contract_start: contractStart,
    });
    if (error) {
      console.error("[organizations] Could not add the owner profile:", error.message);
      await discard(admin, organizationId);
      return { ok: false, error: "Couldn't set up your profile. Try again." };
    }
  }

  await ensureLeaveBalanceRecord(admin, profileId, organizationId, contractStart).catch(() => null);
  await seedReportTemplate(admin, organizationId, profileId);
  return { ok: true, created: { organizationId, profileId } };
}
