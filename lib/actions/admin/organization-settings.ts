"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/require-admin";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import {
  getActorLogContext,
  logActivity,
} from "@/lib/helpers/activity-log";

export interface UpdateOrganizationSettingsResult {
  success: boolean;
  error?: string;
}

async function logOrgSettingsChange(
  actorId: string,
  field: string,
): Promise<void> {
  try {
    const { orgId, actorName } = await getActorLogContext(actorId);
    if (orgId) {
      void logActivity({
        orgId,
        eventType: "org_settings_changed",
        actorId,
        actorName: actorName ?? undefined,
        entityType: "organization",
        metadata: { field },
      });
    }
  } catch (logError) {
    console.error("[activity-log] Failed to log org settings change:", logError);
  }
}

export async function updateReportDeadline(
  hourUtc: number,
): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();

  if (!Number.isInteger(hourUtc) || hourUtc < 0 || hourUtc > 23) {
    return { success: false, error: "Enter an hour between 0 and 23." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({
      report_deadline_hour_utc: hourUtc,
      updated_at: new Date().toISOString(),
      updated_by: admin.id,
    })
    .eq("organization_id", admin.organizationId);

  if (error) {
    return { success: false, error: "Failed to update the report deadline." };
  }

  await logOrgSettingsChange(admin.id, "report_deadline_hour_utc");

  // Every page that computes submission status reads this setting.
  revalidatePath("/", "layout");

  return { success: true };
}

export async function updateOrgName(
  name: string,
): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();

  const trimmed = name.trim();
  if (!trimmed) {
    return { success: false, error: "Organization name cannot be empty." };
  }

  // The sidebar, top nav and invite dialogs read organizations.name, not
  // organization_settings.org_name, so both must be written. The
  // organizations UPDATE policy allows only `owner`, while this action is
  // available to admins too — requireAdminUser() above is the authorisation
  // check, so the service-role client is used for that one table.
  const { orgId } = await getActorLogContext(admin.id);
  if (!orgId) {
    return { success: false, error: "Organization not found." };
  }

  const adminClient = createAdminClient();
  const { data: updatedOrg, error: orgError } = await adminClient
    .from("organizations")
    .update({ name: trimmed })
    .eq("id", orgId)
    .select("id")
    .maybeSingle();

  if (orgError || !updatedOrg) {
    return { success: false, error: "Failed to update organization name." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({ org_name: trimmed, updated_at: new Date().toISOString() })
    .eq("organization_id", admin.organizationId);

  if (error) {
    return { success: false, error: "Failed to update organization name." };
  }

  await logOrgSettingsChange(admin.id, "org_name");

  revalidatePath("/", "layout");
  return { success: true };
}

/** Time zone and working days change how past days are counted: owner only. */
async function ownerOnlyError(): Promise<string | null> {
  const profile = await getCurrentProfile();
  return profile?.role === "owner"
    ? null
    : "Only the owner can change the time zone and working days.";
}

export async function updateTimezone(
  timezone: string,
): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();
  const notOwner = await ownerOnlyError();
  if (notOwner) return { success: false, error: notOwner };

  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
  } catch {
    return { success: false, error: "Invalid timezone." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({ timezone, updated_at: new Date().toISOString() })
    .eq("organization_id", admin.organizationId);

  if (error) {
    return { success: false, error: "Failed to update timezone." };
  }

  await logOrgSettingsChange(admin.id, "timezone");

  revalidatePath("/", "layout");
  return { success: true };
}

export async function updateWorkingDays(
  days: number[],
): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();
  const notOwner = await ownerOnlyError();
  if (notOwner) return { success: false, error: notOwner };

  if (days.length === 0) {
    return { success: false, error: "At least one working day is required." };
  }

  if (days.some((day) => day < 1 || day > 7)) {
    return { success: false, error: "Invalid day value." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({
      working_days: days,
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", admin.organizationId);

  if (error) {
    return { success: false, error: "Failed to update working days." };
  }

  await logOrgSettingsChange(admin.id, "working_days");

  revalidatePath("/", "layout");
  return { success: true };
}

export async function updateReportDeadlineLocal(
  hourLocal: number,
): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();

  if (!Number.isInteger(hourLocal) || hourLocal < 0 || hourLocal > 23) {
    return { success: false, error: "Enter an hour between 0 and 23." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({
      report_deadline_hour_local: hourLocal,
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", admin.organizationId);

  if (error) {
    return { success: false, error: "Failed to update the report deadline." };
  }

  await logOrgSettingsChange(admin.id, "report_deadline_hour_local");

  revalidatePath("/", "layout");
  return { success: true };
}

export async function updateAttendanceSettings(settings: {
  graceMinutes: number;
  fineLateAmount: number;
  fineVeryLateAmount: number;
  fineUninformedAmount: number;
  informedLeavesPerMonth: number;
  shiftFulltimeStart: string;
  shiftMorningStart: string;
  shiftMorningEnd: string;
  shiftEveningStart: string;
  shiftEveningEnd: string;
}): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();

  // Validate grace minutes
  if (
    !Number.isInteger(settings.graceMinutes) ||
    settings.graceMinutes < 0 ||
    settings.graceMinutes > 60
  ) {
    return {
      success: false,
      error: "Grace period must be between 0 and 60 minutes.",
    };
  }

  // Validate fine amounts are non-negative integers
  const fineFields = [
    settings.fineLateAmount,
    settings.fineVeryLateAmount,
    settings.fineUninformedAmount,
  ];
  if (fineFields.some((amount) => !Number.isInteger(amount) || amount < 0)) {
    return {
      success: false,
      error: "Fine amounts must be non-negative whole numbers.",
    };
  }

  // Validate informed leaves per month
  if (
    !Number.isInteger(settings.informedLeavesPerMonth) ||
    settings.informedLeavesPerMonth < 0 ||
    settings.informedLeavesPerMonth > 31
  ) {
    return {
      success: false,
      error: "Informed leaves must be between 0 and 31.",
    };
  }

  // Validate time strings are HH:MM format
  const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
  const timeFields = [
    settings.shiftFulltimeStart,
    settings.shiftMorningStart,
    settings.shiftMorningEnd,
    settings.shiftEveningStart,
    settings.shiftEveningEnd,
  ];
  if (timeFields.some((t) => !timeRegex.test(t))) {
    return { success: false, error: "Shift times must be in HH:MM format." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({
      attendance_grace_minutes: settings.graceMinutes,
      fine_late_amount: settings.fineLateAmount,
      fine_very_late_amount: settings.fineVeryLateAmount,
      fine_uninformed_amount: settings.fineUninformedAmount,
      informed_leaves_per_month: settings.informedLeavesPerMonth,
      shift_fulltime_start: settings.shiftFulltimeStart + ":00",
      shift_morning_start: settings.shiftMorningStart + ":00",
      shift_morning_end: settings.shiftMorningEnd + ":00",
      shift_evening_start: settings.shiftEveningStart + ":00",
      shift_evening_end: settings.shiftEveningEnd + ":00",
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", admin.organizationId);

  if (error) {
    return { success: false, error: "Failed to update attendance settings." };
  }

  await logOrgSettingsChange(admin.id, "attendance_settings");

  revalidatePath("/", "layout");
  return { success: true };
}

/** Largest logo accepted, in bytes of image (the column holds it as base64). */
const LOGO_MAX_BYTES = 500 * 1024;

/** True for addresses that are not on the public internet (no fetching inside networks). */
function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v6 = ip.toLowerCase();
    if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
    return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
  );
}

async function assertPublicHttps(url: URL): Promise<string | null> {
  if (url.protocol !== "https:") return "Use an https:// link.";
  if (url.username || url.password) return "That link can't be used.";
  const { lookup } = await import("node:dns/promises");
  const addresses = await lookup(url.hostname, { all: true }).catch(() => []);
  if (addresses.length === 0) return "That address can't be reached.";
  if (addresses.some((a) => isPrivateAddress(a.address))) return "That link can't be used.";
  return null;
}

/** Downloads a logo from a public https link: at most 3 redirects, 8 seconds and 500 KB. */
async function fetchLogo(link: string): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return { ok: false, error: "That isn't a valid link." };
  }
  const deadline = AbortSignal.timeout(8000);
  for (let hop = 0; hop <= 3; hop += 1) {
    const refused = await assertPublicHttps(url);
    if (refused) return { ok: false, error: refused };
    let response: Response;
    try {
      response = await fetch(url, { redirect: "manual", signal: deadline, headers: { accept: "image/png,image/jpeg" } });
    } catch {
      return { ok: false, error: "Couldn't download that image." };
    }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) return { ok: false, error: "Couldn't download that image." };
      url = new URL(next, url);
      continue;
    }
    if (!response.ok || !response.body) return { ok: false, error: `Couldn't download that image (${response.status}).` };
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (declared > LOGO_MAX_BYTES) return { ok: false, error: "That image is over 500 KB." };
    // Read with a cap, whatever the server claims.
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > LOGO_MAX_BYTES) {
        await reader.cancel();
        return { ok: false, error: "That image is over 500 KB." };
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!png && !jpeg) return { ok: false, error: "That link isn't a PNG or JPEG image. For an SVG logo, export it as PNG first." };
    return { ok: true, dataUrl: `data:image/${png ? "png" : "jpeg"};base64,${bytes.toString("base64")}` };
  }
  return { ok: false, error: "That link redirects too many times." };
}

/** The logo from a link: downloaded once and kept, so the PDFs never depend on that site. */
export async function updateOrgLogoFromLink(link: string): Promise<UpdateOrganizationSettingsResult & { logo?: string }> {
  await requireAdminUser();
  if (typeof link !== "string" || link.length > 2000) return { success: false, error: "That isn't a valid link." };
  const fetched = await fetchLogo(link);
  if (!fetched.ok) return { success: false, error: fetched.error };
  const saved = await updateOrgLogo(fetched.dataUrl);
  return saved.success ? { success: true, logo: fetched.dataUrl } : saved;
}

/**
 * The logo printed on invoices, proposals and agreements. A PNG or JPEG as a
 * data: URI; the bytes are checked, not just the label. null removes it.
 */
export async function updateOrgLogo(dataUrl: string | null): Promise<UpdateOrganizationSettingsResult> {
  const admin = await requireAdminUser();
  let logo: string | null = null;
  if (dataUrl !== null) {
    const match = typeof dataUrl === "string" ? /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null;
    if (!match) return { success: false, error: "Use a PNG or JPEG image." };
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > LOGO_MAX_BYTES) return { success: false, error: "That image is over 500 KB. Export it smaller (about 650 pixels wide is plenty)." };
    const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if ((match[1] === "png" && !png) || (match[1] === "jpeg" && !jpeg)) {
      return { success: false, error: "That file isn't a valid PNG or JPEG." };
    }
    logo = `data:image/${match[1]};base64,${bytes.toString("base64")}`;
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update({ logo, updated_at: new Date().toISOString() })
    .eq("organization_id", admin.organizationId);
  if (error) {
    console.error("[organization] Could not save the logo:", error.message);
    return { success: false, error: "Couldn't save the logo. Try again." };
  }

  await logOrgSettingsChange(admin.id, "logo");
  revalidatePath("/organization");
  return { success: true };
}
