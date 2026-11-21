"use client";

import { cn } from "@/lib/utils";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

const ROUTE_LABELS: Record<string, string> = {
  employees: "Employees",
  departments: "Departments",
  invitations: "Invitations",
  activity: "Activity",
  tasks: "Tasks",
  announcements: "Announcements",
  organization: "Organization",
  templates: "Report templates",
  handbook: "Handbook",
  reports: "My Reports",
  settings: "Settings",
  profile: "Profile",
  account: "Account",
  "track-reports": "Track Reports",
  attendance: "Attendance",
  birthdays: "Birthdays",
  "team-reports": "Team Reports",
  team: "Team Members",
  "missing-reports": "Missing reports",
  new: "New",
  files: "Files",
  hiring: "Hiring",
  applicants: "Applicants",
  form: "Form",
  import: "Import",
  shared: "Shared questions",
  compare: "Compare",
  careers: "Careers site preview",
  site: "Careers site",
  preview: "Preview",
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function labelForDynamicSegment(parent: string | undefined): string | null {
  if (parent === "employees") {
    return "Employee";
  }
  if (parent === "departments") {
    return "Department";
  }
  if (parent === "hiring") {
    return "Role";
  }
  if (parent === "applicants") {
    return "Applicant";
  }
  if (parent === "templates" || parent === "handbook") {
    return "Edit";
  }
  return null;
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const [dynamicLabel, setDynamicLabel] = useState("");

  useEffect(() => {
    const readLabel = () => {
      setDynamicLabel(
        document.documentElement.getAttribute("data-breadcrumb-label") ?? "",
      );
    };

    readLabel();

    const observer = new MutationObserver(readLabel);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-breadcrumb-label"],
    });

    return () => observer.disconnect();
  }, [pathname]);

  const parts = pathname.split("/").filter(Boolean);

  const crumbs: { href: string; label: string }[] = [
    { href: "/", label: "Home" },
  ];

  let href = "";
  let previousPart: string | undefined;

  for (const part of parts) {
    href += `/${part}`;

    if (ROUTE_LABELS[part]) {
      crumbs.push({ href, label: ROUTE_LABELS[part] });
      previousPart = part;
      continue;
    }

    // Handbook docs are addressed by slug; the page sets the title.
    if (previousPart === "handbook" && dynamicLabel) {
      crumbs.push({ href, label: dynamicLabel });
      previousPart = part;
      continue;
    }

    if (UUID_PATTERN.test(part)) {
      const fallback = labelForDynamicSegment(previousPart);
      const label = dynamicLabel || fallback;
      if (label) {
        crumbs.push({ href, label });
      }
      previousPart = part;
      continue;
    }

    previousPart = part;
  }

  return (
    <nav className="flex min-w-0 items-center gap-1.5 overflow-hidden text-sm text-muted-foreground md:ml-4">
      {crumbs.map((segment, index) => {
        // On a phone only the page and its parent are shown: three truncated
        // names ("Ho… > Emplo… > Empl…") tell you nothing.
        const early = crumbs.length > 2 && index < crumbs.length - 2;
        const firstShownOnPhone = crumbs.length > 2 && index === crumbs.length - 2;
        return (
          <Fragment key={`${segment.href}-${index}`}>
            {index > 0 && (
              <ChevronRight
                className={cn(
                  "size-3.5 shrink-0 text-muted-foreground/50",
                  (early || firstShownOnPhone) && "max-sm:hidden",
                )}
              />
            )}
            {index === crumbs.length - 1 ? (
              <span className="min-w-0 truncate font-medium whitespace-nowrap text-foreground">
                {segment.label}
              </span>
            ) : (
              <Link
                href={segment.href}
                className={cn(
                  "min-w-0 truncate whitespace-nowrap transition-colors hover:text-foreground max-sm:max-w-[45%]",
                  early && "max-sm:hidden",
                )}
              >
                {segment.label}
              </Link>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
