import { managesTeam } from "@/lib/helpers/access";
import { getCurrentProfileWithDepartment } from "@/lib/supabase/queries/profile";
import {
  getTeamReportsForDate,
  type TeamRosterMember,
} from "@/lib/supabase/queries/manager/team";
import {
  getSupervisedMembers,
  getSupervisedReportsForDate,
} from "@/lib/supabase/queries/supervisor/team";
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
import { isAwayFromWork } from "@/lib/helpers/report-stats";
import type { TeamMemberReport } from "@/types/team";
import { getOrgHoliday } from "@/lib/supabase/queries/holidays";
import { DateNav } from "@/components/shared/date-nav";
import { getCommentsForReports } from "@/lib/supabase/queries/report-comments";
import { getReactionsForReports } from "@/lib/supabase/queries/report-reactions";
import { TeamReportsView } from "@/components/manager/team-reports-view";
import { TabPage } from "@/components/shared/tab-page";

function countIn(
  members: TeamMemberReport[],
  reportDate: string,
  workingDays: number[],
  holiday = false,
) {
  const isOrgOffDay =
    holiday ||
    (workingDays.length > 0 && !isWorkingDay(reportDate, workingDays));
  if (isOrgOffDay) {
    const submitted = members.filter((member) => member.report != null).length;
    return { submitted, total: submitted };
  }
  const countable = members.filter(
    (member) =>
      !(
        (isAwayFromWork(member.attendanceStatus) || member.joinedToday) &&
        !member.report
      ),
  );
  return {
    submitted: countable.filter((member) => member.report != null).length,
    total: countable.length,
  };
}

export const metadata = { title: "Reports · Team" };

export default async function TeamReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ date: dateParam }, profile, settings] = await Promise.all([
    searchParams,
    getCurrentProfileWithDepartment(),
    getOrganizationSettings(),
  ]);
  const today = todayInTimezone(settings.timezone);
  const date = isValidDateString(dateParam) ? dateParam : today;

  const deptP: Promise<TeamMemberReport[]> =
    profile && managesTeam(profile)
      ? getTeamReportsForDate(date)
      : Promise.resolve([]);
  const supervisedP = profile?.is_supervisor
    ? Promise.all([getSupervisedReportsForDate(date), getSupervisedMembers()])
    : Promise.resolve([[], []] as [TeamMemberReport[], TeamRosterMember[]]);

  // Comments for the day's reports chain off the reports, so a report opens
  // with its comments already there.
  const idsP = Promise.all([deptP, supervisedP]).then(([dept, [supervisees]]) => [
    ...new Set([...dept, ...supervisees].flatMap((m) => (m.report ? [m.report.id] : []))),
  ]);
  const [deptMembers, supervised, templates, comments, reactions] = await Promise.all([
    deptP,
    supervisedP,
    getOrgTemplatesWithFields(),
    idsP.then(getCommentsForReports),
    idsP.then(getReactionsForReports),
  ]);

  const [superviseeReports] = supervised;

  // Off-day awareness: today's view shows "Day Off" not "Missed" for non-working days.
  // A company holiday counts as a day off for everyone, on any date.
  const holiday = await getOrgHoliday(date);
  const isOffDay =
    Boolean(holiday) ||
    (date === today && !isWorkingDay(today, settings.workingDays));
  // Date nav / banner: any non-working calendar day for the selected date.
  const isOrgOffDay =
    Boolean(holiday) ||
    (settings.workingDays.length > 0 &&
      !isWorkingDay(date, settings.workingDays));

  const isDeptManager = Boolean(profile && managesTeam(profile)) && deptMembers.length > 0;
  const deptMemberIds = new Set(deptMembers.map((member) => member.employeeId));
  const exclusiveSupervisees = superviseeReports.filter(
    (member) => !deptMemberIds.has(member.employeeId),
  );

  const section1Label = isDeptManager
    ? profile?.managed_department_names.join(", ") || "Your team"
    : "Reporting to you";
  const section1Members = isDeptManager ? deptMembers : superviseeReports;
  const groups = [
    { key: "main", title: section1Label, members: section1Members },
    ...(isDeptManager && exclusiveSupervisees.length > 0
      ? [
          {
            key: "also",
            title: "Also reporting to you",
            members: exclusiveSupervisees,
          },
        ]
      : []),
  ];
  const everyone = groups.flatMap((group) => group.members);
  const { submitted, total } = countIn(
    everyone,
    date,
    settings.workingDays,
    Boolean(holiday),
  );

  const deadline = getDeadlineContext(settings);
  // At most one middle dot: who, then today's numbers.
  const counts = [
    `${total} ${total === 1 ? "person" : "people"}`,
    `${submitted} in`,
    isOrgOffDay
      ? null
      : `due ${formatHourLabel(settings.reportDeadlineHourLocal)}`,
  ]
    .filter(Boolean)
    .join(", ");
  const description =
    groups.length === 1 ? `${section1Label} · ${counts}` : counts;

  const dateNav = (
    <DateNav
      date={date}
      baseHref="/reports/team"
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

      <TeamReportsView
        dateNav={dateNav}
        groups={groups}
        deadline={deadline}
        emptyMessage={
          isDeptManager ? "No team members yet" : "No one reports to you yet"
        }
        templates={templates}
        reportDate={date}
        viewerRole={profile?.role}
        currentUserId={profile?.id}
        isOffDay={isOffDay}
        comments={comments}
        reactions={reactions}
      />
    </TabPage>
  );
}
