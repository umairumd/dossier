import { EmployeeActionsMenu } from "@/components/admin/employee-actions-menu";
import { AwardItemDialog } from "@/components/admin/award-item-dialog";
import { ExportRecordDialog } from "@/components/admin/export-record-dialog";
import type { AwardedItem } from "@/lib/supabase/queries/admin/awards";
import { ProfileHeader } from "@/components/shared/profile-header";
import { getRoleLabel } from "@/lib/helpers/role-labels";
import type { DepartmentOption } from "@/types/department";
import type { EmployeeListItem } from "@/types/employee";
import type { ReportTemplate } from "@/types/template";

export function EmployeeHeroClient({
  name,
  designation,
  isRemote,
  employmentType,
  avatar,
  employee,
  isSelf,
  departments,
  candidates,
  templates,
  currentTemplateSource,
  currentTemplateSourceName,
  exportRecord,
  awarded,
}: {
  name: string;
  designation?: string | null;
  isRemote?: boolean;
  employmentType?: "full_time" | "part_time";
  avatar?: unknown;
  employee: EmployeeListItem;
  isSelf: boolean;
  departments: DepartmentOption[];
  candidates: EmployeeListItem[];
  templates: ReportTemplate[];
  currentTemplateSource: "individual" | "department" | "default" | "none";
  currentTemplateSourceName: string | null;
  /** Owners and admins: the Export record button (join date and org today). */
  exportRecord?: { joinedOn: string; today: string };
  /** Owners and admins: award-only items this person holds. Omit to hide Award. */
  awarded?: AwardedItem[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      {/* On a phone the name block takes the full row and the buttons sit
          under it; side by side they collapsed onto each other. */}
      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
        <ProfileHeader
          userId={employee.id}
          name={name}
          designation={designation}
          isRemote={isRemote}
          employmentType={employmentType}
          avatar={avatar}
          avatarSize="2xl"
          departmentNames={employee.department_names}
          roleBadge={getRoleLabel(employee.role)}
          notes={[
            employee.status === "invited"
              ? "Invited, hasn't signed in yet"
              : null,
            employee.status === "disabled" ? "Deactivated" : null,
            employee.status === "archived" ? "Archived" : null,
            employee.is_reporting ? null : "Not in daily reports",
            employee.exclude_from_attendance ? "Not in attendance" : null,
          ].filter((note): note is string => Boolean(note))}
        />
      </div>

      {/* On a phone the row spans the width: every button sits on the right. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-end sm:ml-auto">
        {awarded && !isSelf && (
          <AwardItemDialog
            employeeId={employee.id}
            name={name}
            avatar={avatar}
            awarded={awarded}
          />
        )}
        {exportRecord && (
          <ExportRecordDialog
            employeeId={employee.id}
            name={name}
            designation={designation}
            avatar={avatar}
            joinedOn={exportRecord.joinedOn}
            today={exportRecord.today}
          />
        )}
        <div>
          <EmployeeActionsMenu
            employee={employee}
            isSelf={isSelf}
            departments={departments}
            candidates={candidates}
            redirectOnDelete="/employees"
            templates={templates}
            currentTemplateSource={currentTemplateSource}
            currentTemplateSourceName={currentTemplateSourceName}
            hideAssignments={true}
            separateEditButton
          />
        </div>
      </div>
    </div>
  );
}
