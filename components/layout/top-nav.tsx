"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { FlaskConical, Menu, PanelLeft, Search } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { NavLinks } from "@/components/layout/nav-links";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { OPEN_PALETTE_EVENT } from "@/components/layout/command-palette";
import { NotificationBell } from "@/components/layout/notification-bell";
import { UserMenu } from "@/components/layout/user-menu";
import type { NavSection } from "@/components/layout/nav-config";
import type { Notification } from "@/types/notification";
import type { Profile } from "@/types/profile";
import type { Membership } from "@/lib/organizations/active";

export function TopNav({
  mainSections,
  accountSections,
  orgName,
  profile,
  notificationCount,
  notifications,
  memberships = [],
}: {
  mainSections: NavSection[];
  accountSections: NavSection[];
  orgName?: string;
  profile: Profile;
  memberships?: Membership[];
  notificationCount: number;
  notifications: Notification[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-edge bg-background px-4">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Open navigation"
          >
            <Menu />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="flex w-64 flex-col">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Image
                src="/logo.png"
                alt="Dossier"
                width={32}
                height={32}
                className="rounded-sm"
                style={{ width: 32, height: 32 }}
              />
              <span className="text-base font-semibold tracking-tight">
                Dossier
              </span>
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            <NavLinks
              sections={mainSections}
              onNavigate={() => setOpen(false)}
            />
          </div>
          <div className="flex flex-col gap-1 border-t border-border p-4">
            <NavLinks
              sections={accountSections}
              onNavigate={() => setOpen(false)}
            />

            {orgName && (
              <div className="mt-2 flex items-center gap-1.5 px-2.5">
                <span className="truncate text-xs text-muted-foreground">
                  {orgName}
                </span>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 items-center">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="hidden shrink-0 md:inline-flex"
          aria-label="Toggle sidebar"
          onClick={() => window.dispatchEvent(new Event("sidebar-toggle"))}
        >
          <PanelLeft className="size-4" />
        </Button>
        <Breadcrumbs />
      </div>

      <div className="ml-auto flex items-center gap-1">
        {profile.activity_muted ? (
          <Link
            href="/settings"
            title="Testing mode: your actions are not recorded. Click to switch it off."
            className="mr-1 inline-flex h-7 items-center gap-1.5 rounded-full bg-warn/12 px-2.5 text-xs font-medium text-warn ring-1 ring-inset ring-warn/30 transition-colors hover:bg-warn/20"
          >
            <FlaskConical className="size-3.5" />
            <span className="max-sm:hidden">Testing mode</span>
          </Link>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          className="text-foreground/70"
          aria-label="Search"
          title="Search (⌘K)"
          onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        >
          <Search />
        </Button>
        <ThemeToggle />
        <NotificationBell
          initialCount={notificationCount}
          initialNotifications={notifications}
        />
        <div className="md:hidden">
          <UserMenu profile={profile} memberships={memberships} />
        </div>
      </div>
    </header>
  );
}
