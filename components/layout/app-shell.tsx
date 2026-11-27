import { hasTeam, isLeader, managesTeam } from "@/lib/helpers/access";
import { clientNav } from "@/lib/clients/access";
import { navSections } from "@/components/layout/nav-config";
import { CommandPalette } from "@/components/layout/command-palette";
import { BuddyDialogProvider } from "@/components/layout/buddy-dialog";
import { SignedInBuddyProvider } from "@/components/layout/signed-in-buddy";
import { Sidebar } from "@/components/layout/sidebar";
import { TopNav } from "@/components/layout/top-nav";
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from "@/lib/supabase/queries/notifications";
import { getOrganizationName } from "@/lib/supabase/queries/organization";
import type { Profile } from "@/types/profile";
import { membershipsOf } from "@/lib/organizations/active";
import { createAdminClient } from "@/lib/supabase/admin";

export async function AppShell({
  profile,
  children,
}: {
  profile: Profile;
  children: React.ReactNode;
}) {
  // Filter items per role, then drop any section left with zero items —
  // this is what makes navigation capability-driven rather than
  // role-blocked: an Employee simply never sees a "People" or
  // "Organization" header, rather than seeing an "Admin" section they
  // can't use.
  // The client side depends on crew seats, not only the profile.
  const clientAccess = await clientNav();
  const sections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (!item.roles.includes(profile.role)) {
          return false;
        }
        if (item.requiresReporting && !profile.is_reporting) {
          return false;
        }
        if (item.requiresTeam && !hasTeam(profile)) {
          return false;
        }
        if (item.requiresReportingOrTeam && !profile.is_reporting && !hasTeam(profile)) {
          return false;
        }
        if (item.requiresClients && !clientAccess.clients) return false;
        if (item.requiresFinance && !clientAccess.invoices) return false;
        if (item.requiresDocuments && !clientAccess.proposals) return false;
        if (item.requiresVault && !clientAccess.vault) return false;
        return true;
      }),
    }))
    .filter((section) => section.items.length > 0);

  const [orgName, unreadCount, notifications, memberships] = await Promise.all([
    getOrganizationName(),
    getUnreadNotificationCount(),
    getMyNotifications(),
    // Every organization this account belongs to, for the switcher.
    membershipsOf(createAdminClient(), profile.user_id),
  ]);

  const mainSections = sections.filter((section) => !section.pinToBottom);
  const accountSections = sections.filter((section) => section.pinToBottom);

  return (
    // Desktop: the sidebar sits on the app frame and the page sits on a
    // raised, rounded panel that scrolls on its own. Phone: a plain page.
    <div className="flex min-h-svh bg-background md:h-svh md:overflow-hidden md:bg-shell">
      <Sidebar
        mainSections={mainSections}
        accountSections={accountSections}
        orgName={orgName ?? undefined}
        profile={profile}
        memberships={memberships}
      />
      <div className="flex min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        {/* relative: absolutely positioned bits inside the page (screen-reader
            labels, for one) stay inside this scroll area instead of
            stretching the window, which would let it scroll past the app. */}
        <div
          data-app-panel
          className="relative flex min-h-0 flex-1 flex-col bg-background md:overflow-y-auto md:rounded-xl md:border md:border-edge md:shadow-(--panel-shadow)"
        >
        <CommandPalette sections={sections} canPost={isLeader(profile.role) || managesTeam(profile)} />
        <TopNav
          mainSections={mainSections}
          accountSections={accountSections}
          orgName={orgName ?? undefined}
          profile={profile}
          notificationCount={unreadCount}
          notifications={notifications}
          memberships={memberships}
        />
        <main className="isolate flex-1 p-4 md:p-6">
          {/* A page that needs the room (the attendance grid) marks its root
              with data-page-wide and gets the whole panel. */}
          <div className="mx-auto max-w-5xl has-[[data-page-wide]]:max-w-none">
            <SignedInBuddyProvider userId={profile.id} avatar={profile.avatar}>
              <BuddyDialogProvider>{children}</BuddyDialogProvider>
            </SignedInBuddyProvider>
          </div>
        </main>
        </div>
      </div>
    </div>
  );
}
