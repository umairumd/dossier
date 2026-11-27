import { redirect } from "next/navigation";
import { hasClientAccess } from "@/lib/clients/access";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function ClientsLayout({ children }: { children: React.ReactNode }) {
  // Owners and admins always; members by the client access on their profile.
  const profile = await getCurrentProfile();
  if (!profile || !hasClientAccess(profile)) redirect("/");
  return <>{children}</>;
}
