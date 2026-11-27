import { Calendar, Flame, LogOut, TrendingUp } from "lucide-react";
import { SignOutForm } from "@/components/auth/sign-out-form";
import {
  getCurrentProfileWithDepartment,
  getCurrentUserEmail,
} from "@/lib/supabase/queries/profile";
import { getReportStatsData } from "@/lib/supabase/queries/reports";
import { getOrganizationSettings } from "@/lib/supabase/queries/organization-settings";
import { formatDate } from "@/lib/helpers/dates";
import {
  buildAttendanceStatusMap,
  computeReportStats,
} from "@/lib/helpers/report-stats";
import { getRoleLabel } from "@/lib/helpers/role-labels";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/shared/settings-section";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { TwoStepForm } from "@/components/settings/two-step-form";
import { TestingModeForm } from "@/components/settings/testing-mode-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { PersonalDetailsForm } from "@/components/settings/personal-details-form";
import { getMyPersonalDetails } from "@/lib/supabase/queries/personal-details";
import { SettingsProfileBuddy } from "@/components/settings/settings-profile-buddy";
import { PageHeader } from "@/components/shared/page-header";
import { getMyAttendanceHistory } from "@/lib/supabase/queries/home";
import { FigureStrip } from "@/components/shared/figure-strip";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [profile, email, statsRows, settings, attendanceRows, personalDetails] =
    await Promise.all([
      getCurrentProfileWithDepartment(),
      getCurrentUserEmail(),
      getReportStatsData(),
      getOrganizationSettings(),
      getMyAttendanceHistory(),
      getMyPersonalDetails(),
    ]);

  if (!profile) {
    return null;
  }

  const stats = computeReportStats(statsRows, settings.timezone, {
    workingDays: settings.workingDays,
    attendanceByDate: buildAttendanceStatusMap(attendanceRows),
    joinedOn: profile.created_at,
  });

  const figures = [
    { icon: <Flame className="size-4" />, label: "Current streak", value: stats.currentStreak, unit: stats.currentStreak === 1 ? "day" : "days" },
    { icon: <TrendingUp className="size-4" />, label: "30-day completion", value: `${stats.completionPercentage}%`, unit: "" },
    { icon: <Calendar className="size-4" />, label: "This month", value: stats.reportsThisMonth, unit: stats.reportsThisMonth === 1 ? "report" : "reports" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Your profile, personal details, password and sign-in."
      />

      <section className="surface-card rounded-xl bg-card p-5 md:p-6">
        <SettingsProfileBuddy
          userId={profile.id}
          name={profile.full_name}
          designation={profile.designation}
          departmentNames={profile.department_names}
          isRemote={profile.is_remote}
          employmentType={profile.employment_type}
          avatar={profile.avatar}
          roleLabel={getRoleLabel(profile.role)}
          joinedLabel={`Joined ${formatDate(profile.created_at.slice(0, 10))}`}
        />
      </section>

      <ProfileForm
        initialFullName={profile.full_name}
        initialDob={profile.date_of_birth ?? null}
        canChangeDob={profile.role === "owner" || profile.role === "admin"}
        email={email}
        role={getRoleLabel(profile.role)}
        departmentName={profile.department_names.join(", ") || "Unassigned"}
      />

      <PersonalDetailsForm initial={personalDetails} />

      <SettingsSection title="Your reporting" description="The last 30 days.">
        <FigureStrip
          variant="inset"
          figures={figures.map((figure) => ({
            ...figure,
            unit: figure.unit || undefined,
          }))}
        />
      </SettingsSection>

      <ChangePasswordForm />

      <TwoStepForm
        required={
          process.env.MFA_REQUIRED_FOR_ADMINS === "true" &&
          (profile.role === "owner" || profile.role === "admin")
        }
      />

      {profile.role === "owner" ? <TestingModeForm initialOn={profile.activity_muted} /> : null}

      <SettingsSection title="Session" description="Sign out of Dossier on this device.">
        <SignOutForm>
          <Button type="submit" variant="outline" className="self-start">
            <LogOut />
            Sign out
          </Button>
        </SignOutForm>
      </SettingsSection>
    </div>
  );
}
