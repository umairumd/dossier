import { PageTabs, type PageTab } from "@/components/shared/page-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { hasOwnReports } from "@/lib/supabase/queries/reports";
import type { Profile } from "@/types/profile";

/**
 * Which views of Reports, People and Organization a person gets. The sidebar
 * shows one entry per section; the section's layout draws the title and
 * these tabs once, and each tab fills in below.
 */
export function hasTeam(profile: Profile): boolean {
  return (
    profile.role === "owner" ||
    profile.role === "admin" ||
    profile.role === "manager" ||
    Boolean(profile.is_supervisor)
  );
}

export function isAdmin(profile: Profile): boolean {
  return profile.role === "owner" || profile.role === "admin";
}

export async function reportsTabs(profile: Profile): Promise<PageTab[]> {
  const tabs: PageTab[] = [];
  // Someone taken off reporting keeps their old reports under Mine.
  if (profile.is_reporting || (await hasOwnReports())) {
    tabs.push({ key: "mine", label: "Mine", href: "/reports" });
  }
  if (hasTeam(profile)) tabs.push({ key: "team", label: "Team", href: "/reports/team" });
  if (isAdmin(profile)) tabs.push({ key: "all", label: "Everyone", href: "/reports/all" });
  return tabs;
}

export function peopleTabs(profile: Profile): PageTab[] {
  const tabs: PageTab[] = [];
  if (hasTeam(profile)) tabs.push({ key: "team", label: "My team", href: "/people/team" });
  if (isAdmin(profile)) {
    tabs.push(
      { key: "all", label: "Everyone", href: "/people" },
      { key: "chart", label: "Org chart", href: "/people/org-chart" },
      { key: "birthdays", label: "Birthdays", href: "/people/birthdays" },
      { key: "invitations", label: "Invitations", href: "/people/invitations" },
    );
  }
  return tabs;
}

export const ORGANIZATION_TABS: PageTab[] = [
  { key: "settings", label: "Settings", href: "/organization" },
  { key: "departments", label: "Departments", href: "/organization/departments" },
  { key: "templates", label: "Templates", href: "/organization/templates" },
  { key: "handbook", label: "Handbook", href: "/organization/handbook" },
  { key: "files", label: "Files", href: "/organization/files" },
  { key: "system-log", label: "System log", href: "/organization/system-log" },
];

/**
 * Title and tab row of a section. The current tab is read from the address
 * on the client (PageTabs), so this renders once per section, not per tab.
 */
export function SectionHeader({ title, label, tabs }: { title: string; label: string; tabs: PageTab[] }) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={title} />
      <PageTabs label={label} tabs={tabs} />
    </div>
  );
}
