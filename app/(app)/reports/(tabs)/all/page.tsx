import { getOrgReportsForDate } from "@/lib/supabase/queries/admin/org-reports";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { TabPage } from "@/components/shared/tab-page";
import { getOrgHoliday } from "@/lib/supabase/queries/holidays";
import {
  getOrganizationSettings,
  getDeadlineContext,
} from "@/lib/supabase/queries/organization-settings";
import { getOrgTemplatesWithFields } from "@/lib/supabase/queries/templates";
import {
  formatDate,
  formatHourLabel,
  isValidDateString,
  isWorkingDay,
  todayInTimezone,
} from "@/lib/helpers/dates";
import { formatInCount, partitionReporters } from "@/lib/helpers/report-stats";
import { DateNav } from "@/components/shared/date-nav";
import { getCommentsForReports } from "@/lib/supabase/queries/report-comments";
import { getReactionsForReports } from "@/lib/supabase/queries/report-reactions";
import { getReportDate } from "@/lib/supabase/queries/reports";
import { OrgDailyReports } from "@/components/admin/org-daily-reports";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata = { title: "Reports · Everyone" };

export default async function TrackReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    department?: string;
    report?: string;
  }>;
}) {
  const [
    { date: dateParam, department: departmentParam, report: reportParam },
    settings,
  ] = await Promise.all([searchParams, getOrganizationSettings()]);
  const today = todayInTimezone(settings.timezone);
  // ?report=<id> (from a comment notification) opens that report on its day.
  const openReportId =
    reportParam && UUID_PATTERN.test(reportParam) ? reportParam : undefined;
  const reportDate =
    openReportId && !dateParam ? await getReportDate(openReportId) : null;
  const date = isValidDateString(dateParam) ? dateParam : (reportDate ?? today);
  // A company holiday counts as a day off for everyone.
  const holiday = await getOrgHoliday(date);
  const isOrgOffDay =
    Boolean(holiday) ||
    (settings.workingDays.length > 0 &&
      !isWorkingDay(date, settings.workingDays));

  // Comments for the day's reports load with the roster, so a report opens
  // with its comments already there.
  const orgReportsP = getOrgReportsForDate(date);
  const [{ members, departments }, templates, profile, comments, reactions] =
    await Promise.all([
      orgReportsP,
      getOrgTemplatesWithFields(),
      getCurrentProfile(),
      orgReportsP.then((r) =>
        getCommentsForReports(
          r.members.flatMap((m) => (m.report ? [m.report.id] : [])),
        ),
      ),
      orgReportsP.then((r) => getReactionsForReports(r.members.flatMap((m) => (m.report ? [m.report.id] : [])))),
    ]);

  // Off-day: today only (for historical dates the user navigated to, all
  // statuses show correctly regardless).
  const isOffDay =
    Boolean(holiday) ||
    (date === today && !isWorkingDay(today, settings.workingDays));

  const partition = partitionReporters(
    members.map((member) => ({
      id: member.employeeId,
      hasReport: member.report != null,
      attendanceStatus: member.attendanceStatus ?? null,
      joinedToday: member.joinedToday,
    })),
    { orgOffDay: isOrgOffDay },
  );
  const inLabel = formatInCount(
    partition.submitted.length,
    partition.expected,
    partition.away.length,
    { orgOffDay: isOrgOffDay },
  );
  // At most one middle dot: who, then today's numbers.
  const description = `${members.length} ${members.length === 1 ? "person" : "people"} in ${departments.length} ${departments.length === 1 ? "department" : "departments"} · ${[
    inLabel,
    isOrgOffDay || partition.expected === 0
      ? null
      : `due ${formatHourLabel(settings.reportDeadlineHourLocal)}`,
  ]
    .filter(Boolean)
    .join(", ")}`;

  const dateNav = (
    <DateNav
      date={date}
      baseHref="/reports/all"
      label={formatDate(date)}
      timezone={settings.timezone}
      isOffDay={isOrgOffDay}
    />
  );

  return (
    <TabPage description={description} action={dateNav} phoneAction={false}>
      {isOrgOffDay && (
        <p className="rounded-xl bg-fill-subtle px-4 py-3 text-sm text-muted-foreground ring-1 ring-inset ring-edge">
          {holiday
            ? `${holiday.name ? `${holiday.name}: a` : "A"} company holiday. No reports are expected; only voluntary submissions are shown.`
            : `${formatDate(date)} is a non-working day. Only voluntary submissions are shown.`}
        </p>
      )}

      <OrgDailyReports
        dateNav={dateNav}
        members={members}
        departments={departments}
        deadline={getDeadlineContext(settings)}
        templates={templates}
        reportDate={date}
        viewerRole={profile?.role}
        currentUserId={profile?.id}
        isOffDay={isOffDay}
        holiday={Boolean(holiday)}
        focusDepartmentId={departmentParam}
        comments={comments}
        reactions={reactions}
        openReportId={openReportId}
      />
    </TabPage>
  );
}
