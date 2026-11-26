import { hasTeam } from "@/lib/helpers/access";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function EmployeesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The list page and the admin profile branch re-check for owner/admin.
  const profile = await getCurrentProfile();

  const canViewProfiles = profile ? hasTeam(profile) : false;

  if (!canViewProfiles) {
    redirect("/");
  }

  return <>{children}</>;
}
