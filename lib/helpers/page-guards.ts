import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

/**
 * For pages under /organization. The layout's redirect runs alongside the
 * page, not before it, so a page that goes straight to owner/admin queries
 * throws "Not authorized." for anyone else (and reports a live error).
 * Calling this first sends them home before any of that runs.
 */
export async function leaderOnlyPage() {
  const profile = await getCurrentProfile();
  if (!profile?.is_active || (profile.role !== "owner" && profile.role !== "admin")) redirect("/");
  return profile;
}
