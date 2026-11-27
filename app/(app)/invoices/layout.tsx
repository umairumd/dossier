import { redirect } from "next/navigation";
import { canSeeFinance, hasClientAccess } from "@/lib/clients/access";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function InvoicesLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile || !hasClientAccess(profile) || !canSeeFinance(profile)) redirect("/");
  return <>{children}</>;
}
