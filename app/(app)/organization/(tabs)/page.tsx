import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getOrganizationLogo, getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { getAttendanceSettings } from "@/lib/supabase/queries/attendance";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import { TabPage } from "@/components/shared/tab-page";
import { OrgIdentityForm } from "@/components/admin/org-identity-form";
import { OrgScheduleForm } from "@/components/admin/org-schedule-form";
import { OrgAttendanceForm } from "@/components/admin/org-attendance-form";
import { OrgNoticesForm } from "@/components/admin/org-notices-form";
import { OrgBillingForm } from "@/components/admin/org-billing-form";
import { OrgDangerZone } from "@/components/admin/org-danger-zone";
import { getBillingSettings } from "@/lib/supabase/queries/clients/invoices";
import { getNoticeRules } from "@/lib/supabase/queries/notices";
import { SettingsSkeleton } from "./settings-skeleton";

export const metadata = { title: "Organization" };

// Settings tab: identity, schedule, attendance rules and notice rules.
// Templates, the handbook, departments, files and the system log are the
// other tabs.
export default function OrganizationSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsTab />
    </Suspense>
  );
}

async function SettingsTab() {
  const [profile, settings, orgName, attendanceSettings, noticeRules, billing, logo] = await Promise.all([
    getCurrentProfile(),
    getOrganizationSettings(),
    getOrganizationName(),
    getAttendanceSettings(),
    getNoticeRules(),
    getBillingSettings(),
    getOrganizationLogo(),
  ]);

  if (profile?.role !== "owner" && profile?.role !== "admin") {
    redirect("/");
  }

  return (
    <TabPage description={`How ${orgName ?? settings.orgName ?? "your organization"} works in Dossier.`}>
      <OrgIdentityForm initialName={orgName ?? settings.orgName} initialLogo={logo} />

      <OrgScheduleForm
        initialTimezone={settings.timezone}
        initialWorkingDays={settings.workingDays}
        initialDeadlineHour={settings.reportDeadlineHourLocal}
        canEditCalendar={profile?.role === "owner"}
      />

      <OrgAttendanceForm
        initialGraceMinutes={attendanceSettings.graceMinutes}
        initialFineLate={attendanceSettings.fineLateAmount}
        initialFineVeryLate={attendanceSettings.fineVeryLateAmount}
        initialFineUninformed={attendanceSettings.fineUninformedAmount}
        initialInformedLeaves={attendanceSettings.informedLeavesPerMonth}
        initialShiftFulltimeStart={attendanceSettings.shiftFulltimeStart}
        initialShiftMorningStart={attendanceSettings.shiftMorningStart}
        initialShiftMorningEnd={attendanceSettings.shiftMorningEnd}
        initialShiftEveningStart={attendanceSettings.shiftEveningStart}
        initialShiftEveningEnd={attendanceSettings.shiftEveningEnd}
      />

      <OrgNoticesForm initial={noticeRules} />

      {billing ? <OrgBillingForm initial={billing} /> : null}

      {profile.role === "owner" ? <OrgDangerZone organizationName={orgName ?? settings.orgName ?? "this organization"} /> : null}
    </TabPage>
  );
}
