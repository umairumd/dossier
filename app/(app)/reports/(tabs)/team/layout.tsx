import { hasTeam } from "@/lib/helpers/access";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // UI-level gating only — RLS still scopes department vs supervisee data.
  // Supervisors (any role) may use team pages; verify from the profiles
  // query, not from client-side or cookie-only role claims.
  const profile = await getCurrentProfile();

  const canAccessTeamPages = profile ? hasTeam(profile) : false;

  if (!canAccessTeamPages) {
    redirect("/");
  }

  return <>{children}</>;
}
