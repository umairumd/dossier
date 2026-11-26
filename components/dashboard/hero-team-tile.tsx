"use client";

import { EmptyState } from "@/components/shared/empty-state";
import { isAwayFromWork } from "@/lib/helpers/report-stats";
import { firstName } from "@/lib/helpers/text";
import { useState, type ReactNode } from "react";
import { MemberAvatar } from "@/components/mascot/member-avatar";
import { HeroViewHeader } from "@/components/dashboard/hero-view-header";
import { ReportDetailSheet } from "@/components/manager/report-detail-sheet";
import { useOrgNow } from "@/components/mascot/use-org-now";
import { Meter } from "@/components/ui/meter";
import { Tile, TileBody, TileFooterAction, TileHeader } from "@/components/ui/tile";
import { deadlineWindow } from "@/lib/helpers/deadline-window";
import { formatLocalTime } from "@/lib/helpers/time";
import { formatInCount } from "@/lib/helpers/report-stats";
import {
  getSubmissionStatus,
  SUBMISSION_STATUS_LABELS,
  type DeadlineContext,
} from "@/lib/reports/submission-status";
import { cn } from "@/lib/utils";
import type { DailyReport } from "@/types/report";
import type { UserRole } from "@/types/profile";
import type { TeamMemberReport } from "@/types/team";
import type { ReportTemplateWithFields } from "@/types/template";

const LEAVE_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

type Submitted = TeamMemberReport & { report: DailyReport };

function bucket(member: TeamMemberReport, orgOffDay: boolean): "missing" | "submitted" | "away" {
  // Mirrors partitionReporters: leave/half_leave/holiday/weekly_off/absent without a
  // report (or org off day without a report) are away; a filed report wins.
  if (member.report) return "submitted";
  if (isAwayFromWork(member.attendanceStatus) || orgOffDay || member.joinedToday) {
    return "away";
  }
  return "missing";
}

function statusLabel(member: Submitted, deadline: DeadlineContext): string {
  return SUBMISSION_STATUS_LABELS[
    getSubmissionStatus(
      member.report.submitted_at,
      deadline.deadlineHourUtc,
      deadline,
      member.report.report_date,
    )
  ];
}

function deadlineCopy(minutesLeft: number, pastDue: boolean): string {
  if (pastDue) return "Deadline passed";
  if (minutesLeft < 60) return `${minutesLeft} min to deadline`;
  const hours = Math.floor(minutesLeft / 60);
  const rest = minutesLeft % 60;
  if (rest === 0) return `${hours}h to deadline`;
  return `${hours}h ${rest}m to deadline`;
}

function awayCopy(member: TeamMemberReport): string {
  if (
    member.attendanceStatus === "leave" ||
    member.attendanceStatus === "half_leave"
  ) {
    if (member.attendanceStatus === "half_leave") return "Half day";
    if (!member.leaveUntil) return "On leave";
    return `On leave until ${LEAVE_DATE.format(new Date(`${member.leaveUntil}T00:00:00Z`))}`;
  }
  return "Off today";
}

function splitTeam(members: TeamMemberReport[], orgOffDay: boolean) {
  const missing = members
    .filter((member) => bucket(member, orgOffDay) === "missing")
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const submitted = members
    .filter((member): member is Submitted => bucket(member, orgOffDay) === "submitted" && member.report != null)
    .sort((a, b) => (a.report.submitted_at < b.report.submitted_at ? 1 : -1));
  const away = members
    .filter((member) => bucket(member, orgOffDay) === "away")
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  return { missing, submitted, away, expected: missing.length + submitted.length };
}

export function HeroTeamTile({
  label,
  members,
  orgOffDay,
  templates,
  deadline,
  shiftFulltimeStart,
  viewerRole,
  currentUserId,
  onView,
  triggerRef,
  commentCounts,
  wide = false,
}: {
  /** Full hero width (no progress tile beside it): the list runs in two columns. */
  wide?: boolean;
  /** Comment totals per report id: a report with none opens without a fetch. */
  commentCounts?: Record<string, number>;
  label: "Team today" | "Company today";
  members: TeamMemberReport[];
  orgOffDay: boolean;
  templates: ReportTemplateWithFields[];
  deadline: DeadlineContext;
  shiftFulltimeStart: string;
  viewerRole: UserRole;
  currentUserId: string;
  onView: () => void;
  triggerRef: (node: HTMLButtonElement | null) => void;
}) {
  const now = useOrgNow();
  const progress = deadlineWindow(now, deadline.timezone, shiftFulltimeStart, deadline.deadlineHourLocal);
  const [index, setIndex] = useState<number | null>(null);
  const { missing, submitted, away, expected } = splitTeam(members, orgOffDay);
  // Phones always show four; the wide desktop tile shows eight.
  const shownMissing = missing.slice(0, wide ? 8 : 4);
  const more = missing.length - shownMissing.length;
  const morePhone = missing.length - Math.min(missing.length, 4);
  const latest = submitted.slice(0, wide ? 6 : 3);
  // Wide: two columns of people, filled down then across.
  const listClass = wide
    ? "mt-2 grid grid-cols-1 gap-1 md:grid-flow-col md:grid-cols-2 md:gap-x-6"
    : "mt-2 flex flex-col gap-1";
  const listRows = (count: number) =>
    wide ? { gridTemplateRows: `repeat(${Math.ceil(count / 2)}, auto)` } : undefined;
  const everyoneIn = members.length > 0 && missing.length === 0 && expected > 0;
  const allAway = expected === 0 && away.length > 0;
  const inLabel = formatInCount(submitted.length, expected, away.length, { orgOffDay });
  const summaryBits = [
    missing.length > 0 ? `${missing.length} missing` : null,
    away.length > 0 ? `${away.length} away` : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <>
      <Tile className="h-full" style={{ viewTransitionName: "hero-team" }}>
        <TileHeader
          title={label}
          aside={
            !orgOffDay ? (
              <span className={progress.amber ? "text-warn" : undefined}>
                {deadlineCopy(progress.minutesLeft, progress.pastDue)}
              </span>
            ) : undefined
          }
        />
        <TileBody className="mt-3 min-h-0">
          <div
            className={cn(
              "grid min-h-0 flex-1 grid-cols-1 gap-5 md:gap-0",
              wide ? "md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" : "md:grid-cols-2",
            )}
          >
            {/* Phone: a horizontal bar, so the summary takes one short row. */}
            <div className="flex flex-col gap-2 md:hidden">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-2xl font-semibold tabular-nums">
                  {allAway ? "—" : `${completionPct(submitted.length, expected, everyoneIn)}%`}
                </span>
                <span className="min-w-0 truncate text-sm tabular-nums">
                  {inLabel}
                  {!allAway && summaryBits.length > 0 && (
                    <span className="text-muted-foreground"> · {summaryBits.join(", ")}</span>
                  )}
                </span>
              </div>
              {!allAway && (
                <Meter
                  value={everyoneIn ? 1 : submitted.length}
                  max={everyoneIn ? 1 : Math.max(expected, 1)}
                  tone="success"
                  label={inLabel}
                  className="h-2"
                />
              )}
            </div>
            <div className="hidden flex-col items-center justify-center gap-1 text-center md:flex md:pr-4">
              {!allAway ? (
                <CompletionRing
                  done={submitted.length}
                  total={expected}
                  full={everyoneIn}
                  size={104}
                />
              ) : null}
              <p className="mt-2 text-[15px] font-medium tabular-nums">
                {inLabel}
              </p>
              {!allAway && summaryBits.length > 0 && (
                <p className="text-xs text-muted-foreground">{summaryBits.join(" · ")}</p>
              )}
            </div>
            <div className="flex min-w-0 flex-col justify-center md:border-l md:border-edge md:pl-5">
              {members.length === 0 ? (
                <EmptyState size="sm" title="No team members yet" description="People show here once they're added to your team." className="py-2" />
              ) : everyoneIn ? (
                <div>
                  <p className="text-sm font-medium">Latest reports</p>
                  {latest.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No reports yet today</p>
                  ) : (
                    <ul className={listClass} style={listRows(latest.length)}>
                      {latest.map((member, itemIndex) => (
                        <li
                          key={member.report.id}
                          className={itemIndex >= 3 ? "max-md:hidden" : undefined}
                        >
                          <button
                            type="button"
                            // The highlight reaches a little past the row on
                            // both sides, so it frames the row instead of
                            // cutting through the buddy and the text.
                            className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => setIndex(itemIndex)}
                          >
                            <MemberAvatar
                              name={member.fullName}
                              userId={member.employeeId}
                              avatar={member.avatar}
                              size="md"
                            />
                            {/* Who, then when and how, kept together under the name. */}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{firstName(member.fullName)}</p>
                              <p className="truncate text-xs text-muted-foreground tabular-nums">
                                {formatLocalTime(member.report.submitted_at)} · {statusLabel(member, deadline)}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : missing.length > 0 ? (
                <div>
                  <p
                    className={cn(
                      "text-sm font-medium",
                      progress.pastDue && "text-warn",
                    )}
                  >
                    {progress.pastDue ? "Missing" : "Not in yet"}
                  </p>
                  <ul className={listClass} style={listRows(shownMissing.length)}>
                    {shownMissing.map((member) => {
                      const detail =
                        member.attendanceStatus === "half_leave"
                          ? [member.designation, "half day"].filter(Boolean).join(" · ")
                          : member.designation;
                      return (
                        <li
                          key={member.employeeId}
                          className={cn(
                            "flex items-center gap-2",
                            shownMissing.indexOf(member) >= 4 && "max-md:hidden",
                          )}
                        >
                          <MemberAvatar
                            name={member.fullName}
                            userId={member.employeeId}
                            avatar={member.avatar}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{member.fullName}</p>
                            {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {morePhone > 0 && (
                    <button
                      type="button"
                      className={cn(
                        "mt-2 text-sm text-muted-foreground max-md:min-h-11",
                        more === 0 && "md:hidden",
                      )}
                      onClick={onView}
                    >
                      <span className="md:hidden">+{morePhone} more</span>
                      <span className="max-md:hidden">+{more} more</span>
                    </button>
                  )}
                </div>
              ) : allAway ? (
                <p className="text-sm text-muted-foreground">
                  {orgOffDay
                    ? "Nobody is expected to report today. Voluntary reports will show here."
                    : "Everyone is away today."}
                </p>
              ) : null}
              <div className="flex-1" />
            </div>
          </div>
        </TileBody>
        <TileFooterAction ref={triggerRef} onClick={onView}>
          View progress
        </TileFooterAction>
      </Tile>
      <ReportDetailSheet
        members={submitted}
        index={index}
        onIndexChange={setIndex}
        deadline={deadline}
        templates={templates}
        viewerRole={viewerRole}
        currentUserId={currentUserId}
        showProfileLink
        adminView={viewerRole === "admin" || viewerRole === "owner"}
        commentCounts={commentCounts}
      />
    </>
  );
}

export function HeroTeamView({
  label,
  members,
  commentCounts,
  orgOffDay,
  templates,
  deadline,
  shiftFulltimeStart,
  viewerRole,
  currentUserId,
  onClose,
  panelRef,
}: {
  label: "Team today" | "Company today";
  members: TeamMemberReport[];
  commentCounts: Record<string, number>;
  orgOffDay: boolean;
  templates: ReportTemplateWithFields[];
  deadline: DeadlineContext;
  shiftFulltimeStart: string;
  viewerRole: UserRole;
  currentUserId: string;
  onClose: (options?: { restoreFocus?: boolean }) => void;
  panelRef: (node: HTMLDivElement | null) => void;
}) {
  const now = useOrgNow();
  const progress = deadlineWindow(now, deadline.timezone, shiftFulltimeStart, deadline.deadlineHourLocal);
  const [index, setIndex] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { missing, submitted, away, expected } = splitTeam(members, orgOffDay);
  const shown = expanded ? submitted : submitted.slice(0, 5);
  const more = submitted.length - shown.length;
  const deadlineText = orgOffDay ? null : deadlineCopy(progress.minutesLeft, progress.pastDue);
  const inLabel = formatInCount(submitted.length, expected, away.length, { orgOffDay });
  const allAway = expected === 0 && away.length > 0;

  return (
    <Tile style={{ viewTransitionName: "hero-team" }}>
      <HeroViewHeader
        title={label}
        panelRef={panelRef}
        onClose={onClose}
        leading={
          allAway ? undefined : (
            <CompletionRing
              done={submitted.length}
              total={expected}
              full={expected > 0 && missing.length === 0}
              size={28}
            />
          )
        }
        meta={
          <>
            {inLabel}
            {deadlineText ? (
              <>
                {" · "}
                <span className={progress.amber ? "text-warn" : undefined}>
                  {deadlineText}
                </span>
              </>
            ) : null}
          </>
        }
      />
      {members.length === 0 ? (
        <EmptyState size="sm" title="No team members yet" description="People show here once they're added to your team." className="mt-2" />
      ) : (
        <div className="mt-4 grid grid-cols-1 divide-y divide-edge md:grid-cols-3 md:divide-x md:divide-y-0">
          <Column title="Not in yet" count={missing.length}>
            {missing.map((member) => (
              <Person
                key={member.employeeId}
                member={member}
                detail={
                  member.attendanceStatus === "half_leave"
                    ? [member.designation, "half day"].filter(Boolean).join(" · ")
                    : member.designation
                }
              />
            ))}
          </Column>
          <Column title="Submitted" count={submitted.length}>
            {shown.map((member) => {
              const comments = commentCounts[member.report.id] ?? 0;
              const late =
                getSubmissionStatus(
                  member.report.submitted_at,
                  deadline.deadlineHourUtc,
                  deadline,
                  member.report.report_date,
                ) === "late";
              const sheetIndex = submitted.findIndex((item) => item.report.id === member.report.id);
              const extras = [
                comments > 0 ? `${comments} ${comments === 1 ? "comment" : "comments"}` : null,
                late ? "late" : null,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <div key={member.report.id} className="flex items-center gap-2 py-1.5">
                  <MemberAvatar name={member.fullName} userId={member.employeeId} avatar={member.avatar} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{member.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatLocalTime(member.report.submitted_at)}
                      {extras ? ` · ${extras}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline max-md:min-h-11"
                    onClick={() => setIndex(sheetIndex)}
                  >
                    Read
                  </button>
                </div>
              );
            })}
            {more > 0 && (
              <button
                type="button"
                className="mt-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline max-md:min-h-11"
                onClick={() => setExpanded(true)}
              >
                +{more} more
              </button>
            )}
          </Column>
          <Column title="Away today" count={away.length}>
            {away.map((member) => (
              <Person key={member.employeeId} member={member} detail={awayCopy(member)} dimmed />
            ))}
          </Column>
        </div>
      )}
      <ReportDetailSheet
        members={submitted}
        index={index}
        onIndexChange={setIndex}
        deadline={deadline}
        templates={templates}
        viewerRole={viewerRole}
        currentUserId={currentUserId}
        showProfileLink
        adminView={viewerRole === "admin" || viewerRole === "owner"}
        commentCounts={commentCounts}
      />
    </Tile>
  );
}

function Column({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <div className="py-3 md:px-4 md:py-0 md:first:pl-0 md:last:pr-0">
      <p className="field-label">
        {title} · {count}
      </p>
      <div className="mt-2">
        {count === 0 ? <p className="text-sm text-muted-foreground">No one</p> : children}
      </div>
    </div>
  );
}

function Person({
  member,
  detail,
  dimmed = false,
}: {
  member: TeamMemberReport;
  detail: string | null;
  dimmed?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2 py-1.5", dimmed && "opacity-60")}>
      <MemberAvatar name={member.fullName} userId={member.employeeId} avatar={member.avatar} size="md" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{member.fullName}</p>
        {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}

function completionPct(done: number, total: number, full: boolean): number {
  if (full) return 100;
  return total === 0 ? 0 : Math.round((Math.min(done, total) / total) * 100);
}

function CompletionRing({
  done,
  total,
  full,
  size = 64,
}: {
  done: number;
  total: number;
  full: boolean;
  size?: number;
}) {
  const stroke = size < 40 ? 3 : size >= 80 ? 7 : 5;
  const pct = total === 0 ? 0 : Math.round((Math.min(done, total) / total) * 100);
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const ratio = full || total === 0 ? (full ? 1 : 0) : Math.min(1, done / total);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-foreground/15" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circ * ratio} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="stroke-ok"
        />
      </svg>
      {size >= 40 && (
        <span
          className={cn(
            "absolute inset-0 flex items-center justify-center font-medium tabular-nums",
            size >= 80 ? "text-xl font-semibold" : "text-[11px]",
          )}
        >
          {size >= 80 ? `${full ? 100 : pct}%` : `${done}/${total}`}
        </span>
      )}
    </div>
  );
}
