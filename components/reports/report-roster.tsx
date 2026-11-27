"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import {
  DataList,
  DataListChevron,
  DataListRow,
  DataListSection,
  PersonCell,
} from "@/components/shared/data-list";
import type { SegmentedOption } from "@/components/shared/segmented-filter";
import { LocalTime } from "@/components/shared/local-time";
import { PersonTagLegend, PersonTags } from "@/components/shared/person-tags";
import { ReportDetailSheet } from "@/components/manager/report-detail-sheet";
import { ThumbsUpButton } from "@/components/reports/thumbs-up";
import type { ReactionsByReport } from "@/lib/supabase/queries/report-reactions";
import { SubmissionStatusBadge } from "@/components/manager/submission-status-badge";
import {
  type DeadlineContext,
  type SubmissionStatus,
  memberReportStatus,
} from "@/lib/reports/submission-status";
import type { DailyReport, ReportComment } from "@/types/report";
import type { TeamMemberReport } from "@/types/team";
import type { ReportTemplateWithFields } from "@/types/template";
import type { UserRole } from "@/types/profile";

// Who has submitted on a date, as one list (Team Reports, Track Reports).
// Departments or groups are section rows inside the same list; the whole row
// opens the reader, the name opens the profile.

export type RosterFilter = "all" | "submitted" | "pending" | "missed" | "on_leave" | "absent" | "off";

export function rosterStatus(
  member: TeamMemberReport,
  deadline: DeadlineContext,
  reportDate?: string,
  isOffDay?: boolean,
): SubmissionStatus {
  return memberReportStatus(
    {
      submittedAt: member.report?.submitted_at ?? null,
      attendanceStatus: member.attendanceStatus,
      isOnLeave: member.isOnLeave,
      joinedToday: member.joinedToday,
    },
    deadline,
    reportDate,
    isOffDay,
  );
}

export function matchesRosterFilter(status: SubmissionStatus, filter: RosterFilter): boolean {
  if (filter === "all") return true;
  if (filter === "submitted") return status === "on_time" || status === "late";
  return status === filter;
}

/** All, Submitted and Pending always; Missed, On leave, Absent and Off only when present. */
export function rosterFilterOptions(statuses: SubmissionStatus[]): SegmentedOption<RosterFilter>[] {
  const count = (filter: RosterFilter) =>
    statuses.filter((status) => matchesRosterFilter(status, filter)).length;
  const options: SegmentedOption<RosterFilter>[] = [
    { value: "all", label: "All", count: statuses.length },
    { value: "submitted", label: "Submitted", count: count("submitted") },
    { value: "pending", label: "Pending", count: count("pending") },
  ];
  for (const [value, label] of [
    ["missed", "Missed"],
    ["on_leave", "On leave"],
    ["absent", "Absent"],
    ["off", "Off"],
  ] as const) {
    const n = count(value);
    if (n > 0) options.push({ value, label, count: n });
  }
  return options;
}

export interface RosterSection {
  key: string;
  title?: ReactNode;
  aside?: ReactNode;
  members: TeamMemberReport[];
  managerIds?: string[];
  emptyMessage?: string;
}

type Submitted = TeamMemberReport & { report: DailyReport };

const COLUMNS = "minmax(0,1fr) 7.5rem 7rem 1.25rem";

export function ReportRoster({
  sections,
  deadline,
  reportDate,
  isOffDay,
  templates,
  adminView = false,
  viewerRole,
  currentUserId,
  comments,
  initialReportId,
  rowOpensReport = false,
  reactions,
}: {
  /** Thumbs up for the listed reports, keyed by report id. */
  reactions?: ReactionsByReport;
  /**
   * true: the whole row opens the report, like the Mine list (the profile
   * is one click away inside the reader). false: the name links to the
   * profile and the rest of the row opens the report.
   */
  rowOpensReport?: boolean;
  /** Comments for the listed reports, loaded with the roster. */
  comments?: Record<string, ReportComment[]>;
  sections: RosterSection[];
  deadline: DeadlineContext;
  reportDate?: string;
  isOffDay?: boolean;
  templates?: ReportTemplateWithFields[];
  adminView?: boolean;
  viewerRole?: UserRole;
  currentUserId?: string;
  /** Report to open on first render, if it is in the list. */
  initialReportId?: string;
}) {

  // Everyone with a report, once, in list order: previous/next in the reader
  // follows the list.
  const submitted = useMemo(() => {
    const seen = new Set<string>();
    const out: Submitted[] = [];
    for (const section of sections) {
      for (const member of section.members) {
        if (member.report && !seen.has(member.employeeId)) {
          seen.add(member.employeeId);
          out.push(member as Submitted);
        }
      }
    }
    return out;
  }, [sections]);

  const [openIndex, setOpenIndex] = useState<number | null>(() => {
    if (!initialReportId) return null;
    const index = submitted.findIndex((member) => member.report.id === initialReportId);
    return index === -1 ? null : index;
  });

  const open = (employeeId: string) => {
    const index = submitted.findIndex((member) => member.employeeId === employeeId);
    if (index !== -1) setOpenIndex(index);
  };

  return (
    <>
      <DataList columns={COLUMNS} header={["Person", "Status", "Submitted", ""]}>
        {sections.map((section) => (
          <Fragment key={section.key}>
            {section.title != null && (
              <DataListSection title={section.title} aside={section.aside} />
            )}
            {section.members.length === 0 && (
              <li className="px-(--row-x) py-4 text-sm text-muted-foreground">
                {section.emptyMessage ?? "No one matches."}
              </li>
            )}
            {section.members.map((member) => {
              const status = rosterStatus(member, deadline, reportDate, isOffDay);
              const time = member.report ? (
                <LocalTime isoString={member.report.submitted_at} />
              ) : null;
              return (
                <DataListRow
                  key={`${section.key}-${member.employeeId}`}
                  onClick={member.report ? () => open(member.employeeId) : undefined}
                  label={member.report ? `Read ${member.fullName}'s report` : undefined}
                >
                  <PersonCell
                    id={member.employeeId}
                    name={member.fullName}
                    avatar={member.avatar}
                    href={rowOpensReport && member.report ? undefined : `/people/${member.employeeId}`}
                    addon={
                      <>
                        <PersonTags
                          manager={section.managerIds?.includes(member.employeeId) ?? false}
                          remote={member.isRemote}
                          partTime={member.employment_type === "part_time"}
                        />
                      </>
                    }
                    detail={
                      <>
                        {member.designation ?? ""}
                        {time && (
                          <span className="md:hidden">
                            {member.designation ? " · " : ""}
                            {time}
                          </span>
                        )}
                      </>
                    }
                  />
                  <span className="flex items-center justify-end gap-2 md:justify-start">
                    <SubmissionStatusBadge status={status} />
                    {member.report && reactions ? (
                      <span className="relative z-10">
                        <ThumbsUpButton
                          reportId={member.report.id}
                          initial={reactions[member.report.id]}
                          canReact={member.employeeId !== currentUserId}
                        />
                      </span>
                    ) : null}
                  </span>
                  <span className="hidden text-[13px] tabular-nums text-muted-foreground md:block">
                    {time ?? "—"}
                  </span>
                  <DataListChevron show={Boolean(member.report)} />
                </DataListRow>
              );
            })}
          </Fragment>
        ))}
      </DataList>
      <PersonTagLegend tags={["manager", "remote", "part_time"]} className="mt-3 px-1" />

      <ReportDetailSheet
        members={submitted}
        index={openIndex}
        onIndexChange={setOpenIndex}
        deadline={deadline}
        adminView={adminView}
        templates={templates}
        viewerRole={viewerRole}
        currentUserId={currentUserId}
        initialComments={comments}
        reactions={reactions}
      />
    </>
  );
}
