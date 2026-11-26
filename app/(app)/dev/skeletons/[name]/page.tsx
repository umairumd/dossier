import { notFound } from "next/navigation";
import type { ComponentType } from "react";
import HomeLoading from "../../../(home)/loading";
import TeamReportsLoading from "../../../reports/(tabs)/team/loading";
import TeamMembersLoading from "../../../people/(tabs)/team/loading";
import ActivityLoading from "../../../activity/loading";
import AttendanceLoading from "../../../attendance/loading";
import BirthdaysLoading from "../../../people/(tabs)/birthdays/loading";
import DepartmentLoading from "../../../organization/departments/[id]/loading";
import DepartmentsLoading from "../../../organization/(tabs)/departments/loading";
import EmployeeLoading from "../../../people/[id]/loading";
import { EveryoneSkeleton as EmployeesLoading } from "../../../people/(tabs)/everyone-skeleton";
import InvitationsLoading from "../../../people/(tabs)/invitations/loading";
import HandbookLoading from "../../../handbook/loading";
import HandbookDocLoading from "../../../handbook/[slug]/loading";
import { SettingsSkeleton as OrganizationLoading } from "../../../organization/(tabs)/settings-skeleton";
import HandbookAdminLoading from "../../../organization/(tabs)/handbook/loading";
import HandbookEditorLoading from "../../../organization/handbook/[id]/loading";
import TemplateLoading from "../../../organization/templates/[id]/loading";
import TemplatesLoading from "../../../organization/(tabs)/templates/loading";
import { MineSkeleton as ReportsLoading } from "../../../reports/(tabs)/mine-skeleton";
import SettingsLoading from "../../../settings/loading";
import TrackReportsLoading from "../../../reports/(tabs)/all/loading";

// Development only: renders a route's loading state on its own, so skeletons
// can be compared with the real page (/dev/skeletons/employees next to
// /employees). Returns 404 in production.
const LOADERS: Record<string, ComponentType> = {
  home: HomeLoading,
  "team-reports": TeamReportsLoading,
  team: TeamMembersLoading,
  activity: ActivityLoading,
  attendance: AttendanceLoading,
  birthdays: BirthdaysLoading,
  department: DepartmentLoading,
  departments: DepartmentsLoading,
  employee: EmployeeLoading,
  employees: EmployeesLoading,
  invitations: InvitationsLoading,
  handbook: HandbookLoading,
  "handbook-doc": HandbookDocLoading,
  organization: OrganizationLoading,
  "org-handbook": HandbookAdminLoading,
  "org-handbook-editor": HandbookEditorLoading,
  template: TemplateLoading,
  templates: TemplatesLoading,
  reports: ReportsLoading,
  settings: SettingsLoading,
  "track-reports": TrackReportsLoading,
};

export default async function SkeletonPreviewPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { name } = await params;
  const Loader = LOADERS[name];
  if (!Loader) notFound();
  return <Loader />;
}
