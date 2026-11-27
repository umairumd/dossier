import { getAuthAssurance, getAuthUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { membershipsOf, setActiveOrganization } from "@/lib/organizations/active";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { OrgNowProvider } from "@/components/mascot/use-org-now";
import { updateLastSeen } from "@/lib/actions/profile";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from "@/lib/supabase/queries/notifications";

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

/** Last seen is written at most every five minutes. */
function lastSeenIsStale(lastSeenAt: string | null | undefined): boolean {
  if (!lastSeenAt) return true;
  return Date.now() - new Date(lastSeenAt).getTime() > LAST_SEEN_THROTTLE_MS;
}

/** The server's clock for this request, read once per render of the layout. */
function serverClock(): number {
  return Date.now();
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Start the shell's own reads now, alongside the profile, instead of after
  // it: they are cache()-wrapped, so AppShell picks up the same requests.
  void getOrganizationName();
  void getUnreadNotificationCount();
  void getMyNotifications();

  const profile = await getCurrentProfile();

  if (!profile) {
    // Not "/login" — the user has a valid session (the proxy already
    // guarantees that for any route reaching this layout); redirecting to
    // /login would immediately bounce back to "/" and loop forever.
    //
    // Usually this means the session's active organization no longer has
    // this account (removed, or the claim is stale): point the claims at
    // another membership and let the next request pick it up. An account
    // with no organization at all goes to create one.
    const user = await getAuthUser();
    if (user) {
      const admin = createAdminClient();
      const memberships = await membershipsOf(admin, user.userId);
      const next = memberships.find((m) => m.isActive) ?? memberships[0];
      if (next && next.profileId !== user.id) {
        await setActiveOrganization(admin, user.userId, next.organizationId, next.profileId);
        redirect(`/switching?org=${next.organizationId}`);
      }
      if (memberships.length === 0) {
        // Archived everywhere: deactivated. Never belonged anywhere: start one.
        const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("user_id", user.userId).not("organization_id", "is", null);
        redirect((count ?? 0) > 0 ? "/deactivated" : "/organizations/new");
      }
    }
    redirect("/no-profile");
  }

  if (!profile.is_active) {
    redirect("/deactivated");
  }

  if (!profile.has_onboarded) {
    redirect("/onboarding");
  }

  // Owners and admins can read everyone's records, so once
  // MFA_REQUIRED_FOR_ADMINS is switched on they must have two-step sign-in.
  if (
    process.env.MFA_REQUIRED_FOR_ADMINS === "true" &&
    (profile.role === "owner" || profile.role === "admin")
  ) {
    const assurance = await getAuthAssurance();
    if (assurance && !assurance.twoStep) {
      redirect("/mfa/setup");
    }
  }

  if (lastSeenIsStale(profile.last_seen_at)) {
    void updateLastSeen(profile.id);
  }

  // One instant for the first render of every clock on the page, so the
  // server's HTML and the browser's first render agree (see useOrgNow).
  return (
    <OrgNowProvider serverNow={serverClock()}>
      <AppShell profile={profile}>{children}</AppShell>
    </OrgNowProvider>
  );
}
