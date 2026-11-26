"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { SegmentedFilter, type SegmentedOption } from "@/components/shared/segmented-filter";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { DepartmentActionsMenu } from "@/components/admin/department-actions-menu";
import { DepartmentStatusBadge } from "@/components/admin/department-status-badge";
import { cn } from "@/lib/utils";
import type { DepartmentListItem, ManagerCandidate } from "@/types/department";

type StatusFilter = "all" | "active" | "archived";


function peopleLabel(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

export function DepartmentList({
  departments,
  managerCandidates,
  completion,
  offDay = false,
  phoneAction,
}: {
  /** The New department button, kept in the phone toolbar row. */
  phoneAction?: React.ReactNode;
  departments: DepartmentListItem[];
  managerCandidates: ManagerCandidate[];
  /** Today's reports by department: submitted of expected. */
  completion?: Record<string, { submitted: number; total: number }>;
  /** Today is a day off: no bar, no "0 of N". */
  offDay?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");

  const filtered = useMemo(() => {
    const byStatus =
      statusFilter === "all"
        ? departments
        : statusFilter === "archived"
          ? departments.filter((d) => d.archived_at)
          : departments.filter((d) => !d.archived_at);

    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return byStatus;
    }

    return byStatus.filter(
      (department) =>
        department.name.toLowerCase().includes(normalized) ||
        department.manager_name?.toLowerCase().includes(normalized)
    );
  }, [departments, query, statusFilter]);

  const archivedCount = departments.filter((department) => department.archived_at).length;
  const options: SegmentedOption<StatusFilter>[] = [
    { value: "active", label: "Active", count: departments.length - archivedCount },
    ...(archivedCount > 0
      ? [{ value: "archived" as const, label: "Archived", count: archivedCount }]
      : []),
    { value: "all", label: "All", count: departments.length },
  ];

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        trailing={phoneAction}
        active={(query.trim() ? 1 : 0) + (statusFilter !== "active" ? 1 : 0)}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <div className="min-w-0 flex-1">
          <FilterSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search departments…"
          />
        </div>
        <SegmentedFilter
          label="Department status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={options}
        />
      </ListToolbar>

      {filtered.length === 0 ? (
        <EmptyState
          illustration={departments.length === 0 ? "departments" : "search"}
          title={departments.length === 0 ? "No departments yet" : "No departments match your filters"}
          description={
            departments.length === 0
              ? "Create a department to group people and give them a manager."
              : "Try a different search."
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((department) => {
            const today = completion?.[department.id];
            const members = department.members ?? [];
            const faces = members.slice(0, 4);
            const empty = department.employee_count === 0;
            const pct = today && today.total > 0 ? Math.round((today.submitted / today.total) * 100) : 0;
            return (
              <li
                key={department.id}
                className={cn(
                  "surface-card group relative flex flex-col gap-4 rounded-xl bg-card p-5 transition-colors hover:bg-fill-subtle",
                  department.archived_at && "opacity-70",
                )}
              >
                <Link
                  href={`/organization/departments/${department.id}`}
                  aria-label={`Open ${department.name}`}
                  className="absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-medium">{department.name}</span>
                      {department.archived_at && <DepartmentStatusBadge archivedAt={department.archived_at} />}
                    </span>
                    {empty ? (
                      <span className="text-[13px] text-warn">No members yet</span>
                    ) : (
                      <span className="text-[13px] text-muted-foreground">{peopleLabel(department.employee_count)}</span>
                    )}
                  </div>
                  <span className="relative z-10 -mt-1 -mr-2">
                    <DepartmentActionsMenu department={department} managerCandidates={managerCandidates} />
                  </span>
                </div>

                {empty ? (
                  <p className="text-[13px] text-muted-foreground">Add people from the department page.</p>
                ) : (
                  <div className="flex items-center">
                    {faces.map((member, index) => (
                      <MemberAvatar
                        key={member.id}
                        userId={member.id}
                        name={member.name}
                        avatar={member.avatar}
                        size="sm"
                        className={index > 0 ? "-ml-1.5" : undefined}
                      />
                    ))}
                    {members.length > faces.length ? (
                      <span className="-ml-1.5 flex size-7 items-center justify-center rounded-full bg-fill-active text-[11px] font-medium text-muted-foreground tabular-nums">
                        +{members.length - faces.length}
                      </span>
                    ) : null}
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between text-[13px]">
                    <span className="text-muted-foreground">Reported today</span>
                    <span className="tabular-nums">
                      {offDay && !(today && today.submitted > 0)
                        ? "Day off"
                        : today && today.total > 0
                          ? `${today.submitted} of ${today.total}`
                          : "None expected"}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "h-1.5 overflow-hidden rounded-full bg-fill-active",
                      offDay && !(today && today.submitted > 0) && "invisible",
                    )}
                  >
                    <div
                      className={cn("h-full rounded-full", pct === 100 ? "bg-ok" : "bg-foreground/50")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-auto flex items-center gap-2 border-t border-line pt-3 text-[13px]">
                  {department.managers.length > 0 ? (
                    <>
                      <span className="flex shrink-0">
                        {department.managers.map((manager) => (
                          <MemberAvatar
                            key={manager.id}
                            userId={manager.id}
                            name={manager.full_name}
                            avatar={manager.avatar}
                            size="xs"
                            className="-ml-1 first:ml-0"
                          />
                        ))}
                      </span>
                      <span className="truncate">{department.manager_name}</span>
                      <span className="shrink-0 text-muted-foreground">· {department.managers.length === 1 ? "Manager" : "Managers"}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">No manager</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
