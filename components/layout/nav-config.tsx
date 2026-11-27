import {
  BookOpen,
  Briefcase,
  CalendarCheck,
  FilePen,
  FileText,
  Home,
  Landmark,
  ListTodo,
  Megaphone,
  Receipt,
  Settings,
  UsersRound,
  Zap, KeyRound } from "lucide-react";
import type { ReactNode } from "react";
import type { UserRole } from "@/types/profile";

const ALL_ROLES: UserRole[] = ["owner", "admin", "member"];

export interface NavItem {
  label: string;
  href: string;
  // A pre-rendered element, not a component reference: NavItem[] crosses
  // from server components (Sidebar, TopNav) into the client NavLinks
  // component as a prop, and a raw component/function isn't serializable
  // across that boundary — only an already-built element is.
  icon: ReactNode;
  roles: UserRole[];
  // When true, AppShell requires manager role or is_supervisor.
  requiresTeam?: boolean;
  // When true, hidden for people excluded from reporting (is_reporting off).
  requiresReporting?: boolean;
  // When true, shown to anyone who reports or has a team (the Reports page
  // has a tab for each).
  requiresReportingOrTeam?: boolean;
  // Clients workspace: leaders always; members by the grants on their
  // profile (client access, finance, documents).
  requiresClients?: boolean;
  requiresFinance?: boolean;
  requiresDocuments?: boolean;
  /** Owners, admins and crew members with the vault switch on some client. */
  requiresVault?: boolean;
  // Small label after the name, e.g. "Soon". Set by AppShell.
  tag?: string;
}

export interface NavSection {
  // Empty title = no header rendered (used for the always-visible Home
  // item, which doesn't belong under any capability grouping).
  title: string;
  items: NavItem[];
  // Footer cluster (Settings / Organization). Title is empty so NavLinks
  // does not render an "Account" heading; AppShell pins this block to the
  // bottom of the sidebar / mobile sheet.
  pinToBottom?: boolean;
}

// Navigation is organized by what a person does, not by role: one entry per
// section, and the section's tabs (Reports: Mine · Team · Everyone; People:
// My team · Everyone · Org chart · Birthdays · Invitations; Organization:
// Settings · Departments · Files · System log) carry the rest. Every item
// still declares which roles see it — AppShell filters items per role (and
// the supervisor / reporting flags) and drops any section that ends up empty.
export const navSections: NavSection[] = [
  {
    title: "",
    items: [
      {
        label: "Home",
        href: "/",
        icon: <Home className="size-4" />,
        roles: ALL_ROLES,
      },
    ],
  },
  {
    title: "My Work",
    items: [
      {
        label: "Reports",
        href: "/reports",
        icon: <FileText className="size-4" />,
        roles: ALL_ROLES,
        requiresReportingOrTeam: true,
      },
      {
        label: "Activity",
        href: "/activity",
        icon: <Zap className="size-4" />,
        roles: ALL_ROLES,
      },
      {
        label: "Tasks",
        href: "/tasks",
        icon: <ListTodo className="size-4" />,
        roles: ALL_ROLES,
      },
      {
        label: "Announcements",
        href: "/announcements",
        icon: <Megaphone className="size-4" />,
        roles: ALL_ROLES,
      },
      {
        label: "Handbook",
        href: "/handbook",
        icon: <BookOpen className="size-4" />,
        roles: ALL_ROLES,
      },
    ],
  },
  {
    title: "Team",
    items: [
      {
        label: "People",
        href: "/people",
        icon: <UsersRound className="size-4" />,
        roles: ALL_ROLES,
        requiresTeam: true,
      },
      {
        label: "Attendance",
        href: "/attendance",
        icon: <CalendarCheck className="size-4" />,
        roles: ALL_ROLES,
      },
      {
        label: "Hiring",
        href: "/hiring",
        icon: <Briefcase className="size-4" />,
        roles: ["owner", "admin"],
      },
    ],
  },
  {
    title: "Clients",
    items: [
      {
        label: "Clients",
        href: "/clients",
        icon: <Briefcase className="size-4" />,
        roles: ALL_ROLES,
        requiresClients: true,
      },
      {
        label: "Invoices",
        href: "/invoices",
        icon: <Receipt className="size-4" />,
        roles: ALL_ROLES,
        requiresFinance: true,
      },
      {
        label: "Proposals",
        href: "/documents",
        icon: <FilePen className="size-4" />,
        roles: ALL_ROLES,
        requiresDocuments: true,
      },
      {
        label: "Vault",
        href: "/vault",
        icon: <KeyRound className="size-4" />,
        roles: ALL_ROLES,
        requiresVault: true,
      },
    ],
  },
  {
    title: "",
    pinToBottom: true,
    items: [
      {
        label: "Settings",
        href: "/settings",
        icon: <Settings className="size-4" />,
        roles: ALL_ROLES,
      },
      {
        label: "Organization",
        href: "/organization",
        icon: <Landmark className="size-4" />,
        roles: ["owner", "admin"],
      },
    ],
  },
];
