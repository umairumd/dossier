import { redirect } from "next/navigation";
import { canDraftDocuments, hasClientAccess } from "@/lib/clients/access";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export default async function DocumentsLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile || !hasClientAccess(profile) || !canDraftDocuments(profile)) redirect("/");
  return <>{children}</>;
}
