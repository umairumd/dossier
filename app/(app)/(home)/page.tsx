import { isLeader, managesTeam } from "@/lib/helpers/access";
import { getCurrentProfileWithDepartment } from "@/lib/supabase/queries/profile";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";
import { EmployeeDashboard } from "@/components/dashboard/employee-dashboard";
import { ManagerDashboard } from "@/components/dashboard/manager-dashboard";
import { parseHeroPanel } from "@/components/dashboard/hero-controller";

export const metadata = { title: "Home" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ hero?: string }>;
}) {
  const { hero } = await searchParams;
  const initialPanel = parseHeroPanel(hero);
  const profile = await getCurrentProfileWithDepartment();

  if (!profile) {
    // (app)/layout.tsx already redirects to /no-profile before this ever
    // renders — this is just a type-safety fallback, not a reachable path.
    return null;
  }

  // Leadership comes first: an owner or admin who also manages a department
  // still runs the whole organization, and the organization dashboard covers
  // their department too (Departments section).
  if (isLeader(profile.role)) {
    return <AdminDashboard initialPanel={initialPanel} />;
  }

  if (managesTeam(profile)) {
    return <ManagerDashboard profile={profile} initialPanel={initialPanel} />;
  }

  return <EmployeeDashboard profile={profile} initialPanel={initialPanel} />;
}
