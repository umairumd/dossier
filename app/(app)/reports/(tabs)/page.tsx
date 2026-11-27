import { isJoinDay } from "@/lib/reports/join-day";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { reportsTabs } from "@/components/layout/section-tabs";
import { TabPage } from "@/components/shared/tab-page";
import { MineSkeleton } from "./mine-skeleton";
import {
  getMyReportById,
  getTodayReport,
  getReportHistory,
} from "@/lib/supabase/queries/reports";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import {
  getOrgTemplatesWithFields,
  resolveTemplate,
} from "@/lib/supabase/queries/templates";
import { getDeadlineContext } from "@/lib/supabase/queries/organization-settings";
import { getAttendanceSettings } from "@/lib/supabase/queries/attendance";
import { ReportsToday } from "@/components/reports/today-report";
import { getHomeDay } from "@/lib/supabase/queries/home";
import { getCommentsForReports } from "@/lib/supabase/queries/report-comments";
import { getReactionsForReports } from "@/lib/supabase/queries/report-reactions";
import { REPORT_PAGE_SIZE } from "@/lib/reports/constants";
import { ReportHistoryBrowser } from "@/components/reports/report-history-browser";
import { ReportHistoryPagination } from "@/components/reports/report-history-pagination";
import { ReportSearch } from "@/components/reports/report-search";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";


export const metadata = { title: "Reports" };

type Search = Promise<{ page?: string; view?: string; report?: string }>;

export default function DailyReportPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<MineSkeleton />}>
      <MineTab searchParams={searchParams} />
    </Suspense>
  );
}

async function MineTab({ searchParams }: { searchParams: Search }) {
  const { page: pageParam, view, report } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? "1") || 1);

  // One round of reads; the template chains off the profile inside it.
  const profileP = getCurrentProfile();
  const historyP = getReportHistory(page, REPORT_PAGE_SIZE);
  const viewReportP = view ? getMyReportById(view) : Promise.resolve(null);
  const [todayReport, history, day, profile, templates, viewReport, attendanceSettings, resolved, comments, reactions] =
    await Promise.all([
      getTodayReport(),
      historyP,
      getHomeDay(),
      profileP,
      getOrgTemplatesWithFields(),
      viewReportP,
      getAttendanceSettings(),
      profileP.then((p) => (p ? resolveTemplate(p.id, p.department_ids) : null)),
      // Comments for the listed reports, so a report opens with them in place.
      Promise.all([historyP, viewReportP]).then(([h, v]) =>
        getCommentsForReports([...new Set([...h.reports.map((r) => r.id), ...(v ? [v.id] : [])])]),
      ),
      Promise.all([historyP, viewReportP]).then(([h, v]) =>
        getReactionsForReports([...new Set([...h.reports.map((r) => r.id), ...(v ? [v.id] : [])])]),
      ),
    ]);

  const template = resolved ?? undefined;
  const { reports: reportHistory, total } = history;

  // Someone who never reports (an owner, say) lands on the first view that
  // is theirs; the Mine tab stays reachable while old reports exist.
  if (profile && !profile.is_reporting && total === 0 && !view) {
    const other = (await reportsTabs(profile)).find((tab) => tab.key !== "mine");
    if (other) redirect(other.href);
  }
  const { settings, todayDate: today, isOffDay, onFullDayLeave } = day;
  const deadline = getDeadlineContext(settings);
  const totalPages = Math.ceil(total / REPORT_PAGE_SIZE);

  return (
    <TabPage
      description={
        profile && !profile.is_reporting
          ? "You aren't expected to submit daily reports. Anything you wrote before stays here."
          : undefined
      }
    >

      {/* People excluded from reporting keep their history (old links and
          comments still open here) but have nothing to write today. */}
      {profile && profile.is_reporting && (
        <ReportsToday
          initialOpen={report === "open"}
          userId={profile.id}
          todayReport={todayReport}
          template={template}
          isOffDay={isOffDay}
          onFullDayLeave={onFullDayLeave}
          orgDate={today}
          timeZone={settings.timezone}
          deadlineHourLocal={settings.reportDeadlineHourLocal}
          shiftFulltimeStart={attendanceSettings.shiftFulltimeStart}
          joinedToday={isJoinDay(profile, today, settings.timezone)}
        />
      )}

      <Card>
        <CardTitleHeader title="Report history" />
        <CardContent className="flex flex-col gap-4">
          <ReportSearch
            deadline={deadline}
            userName={profile?.full_name ?? ""}
            avatar={profile?.avatar}
            templates={templates}
            viewerRole={profile?.role}
            currentUserId={profile?.id}
          >
            {reportHistory.length === 0 && page === 1 && !viewReport ? (
              <EmptyState
                illustration="reports"
                art="no-reports"
                title={profile?.is_reporting === false ? "No reports here" : "No reports submitted yet."}
                description={
                  profile?.is_reporting === false
                    ? "Reports you wrote earlier would show here."
                    : "Submit your first daily report above."
                }
                className="py-8"
              />
            ) : reportHistory.length === 0 && !viewReport ? (
              <EmptyState
                illustration="reports"
                title="No more reports."
                action={
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/reports">Back to My Reports</Link>
                  </Button>
                }
              />
            ) : reportHistory.length === 0 && viewReport ? (
              <ReportHistoryBrowser
                reports={[]}
                deadline={deadline}
                userName={profile?.full_name ?? ""}
                avatar={profile?.avatar}
                showProfileLink={false}
                templates={templates}
                isOwnReport
                viewerRole={profile?.role}
                currentUserId={profile?.id}
                initialViewId={view}
                viewReport={viewReport}
                comments={comments}
                reactions={reactions}
              />
            ) : (
              <ReportHistoryPagination
                page={page}
                totalPages={totalPages}
                rowCount={reportHistory.length}
              >
                <ReportHistoryBrowser
                  reports={reportHistory}
                  deadline={deadline}
                  userName={profile?.full_name ?? ""}
                avatar={profile?.avatar}
                  showProfileLink={false}
                  templates={templates}
                  isOwnReport
                  viewerRole={profile?.role}
                  currentUserId={profile?.id}
                  initialViewId={view}
                  viewReport={viewReport}
                  comments={comments}
                  reactions={reactions}
                />
              </ReportHistoryPagination>
            )}
          </ReportSearch>
        </CardContent>
      </Card>
    </TabPage>
  );
}
