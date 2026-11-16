"use client";

import { useMemo, useState } from "react";
import { DataList, DataListRow, PersonCell } from "@/components/shared/data-list";
import { EmptyState } from "@/components/shared/empty-state";
import { InvitationActionsMenu } from "@/components/admin/invitation-actions-menu";
import { LocalDateTime } from "@/components/shared/local-datetime";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { getRoleLabel } from "@/lib/helpers/role-labels";
import { Badge } from "@/components/ui/badge";
import type { InvitationStatus } from "@/lib/invites/tokens";
import type { EmployeeListItem } from "@/types/employee";

const COLUMNS = "minmax(0,1.3fr) minmax(0,1fr) 5.5rem 9rem 7.5rem 2rem";

/** What to say about someone's invitation link. */
function linkLabel(status: InvitationStatus | undefined): {
  text: string;
  variant: "neutral" | "success" | "warning" | "danger";
  title?: string;
} {
  if (!status) return { text: "No link", variant: "neutral", title: "Send an invitation to give them a link." };
  if (status.state === "expired") return { text: "Expired", variant: "warning", title: "Send a new invitation." };
  if (status.state === "revoked") return { text: "Cancelled", variant: "neutral", title: "Send a new invitation." };
  if (status.lastFailure) return { text: "Problem", variant: "danger", title: status.lastFailure };
  if (status.continueCount > 0) {
    return { text: "Setting up", variant: "success", title: "They pressed Continue and are part-way through setup." };
  }
  if (status.state === "opened") {
    return {
      text: status.openCount === 1 ? "Opened" : `Opened ${status.openCount}×`,
      variant: "success",
      title: "The link has been opened. Mail apps can open links too, so this is a hint, not proof.",
    };
  }
  return { text: "Not opened", variant: "neutral" };
}

export function InvitationList({
  invitations,
  statuses = {},
  currentUserId,
}: {
  invitations: EmployeeListItem[];
  /** How each person's newest link stands, keyed by their id. */
  statuses?: Record<string, InvitationStatus>;
  currentUserId: string;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return invitations;
    }

    return invitations.filter(
      (inv) =>
        inv.full_name.toLowerCase().includes(normalized) ||
        inv.email?.toLowerCase().includes(normalized),
    );
  }, [invitations, query]);

  return (
    <div className="flex flex-col gap-4">
      <FilterSearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search invitations…"
      />

      {filtered.length === 0 ? (
        <EmptyState
          illustration={invitations.length === 0 ? "invitations" : "search"}
          title={invitations.length === 0 ? "No pending invitations" : "No invitations match your search"}
          description={
            invitations.length === 0
              ? "People you invite appear here until they've set up their account."
              : "Try a different name or email address."
          }
        />
      ) : (
        <DataList
          columns={COLUMNS}
          header={["Person", "Department", "Role", "Invited", "Link", ""]}
        >
          {filtered.map((invitation) => (
            <DataListRow key={invitation.id}>
              <PersonCell
                id={invitation.id}
                name={invitation.full_name}
                avatar={invitation.avatar}
                detail={
                  <>
                    {invitation.email ?? "—"}
                    <span className="md:hidden"> · {linkLabel(statuses[invitation.id]).text}</span>
                  </>
                }
              />
              <span className="hidden truncate text-[13.5px] text-foreground/80 md:block">
                {invitation.department_names.join(", ") || "—"}
              </span>
              <span className="hidden text-[13px] text-foreground/80 md:block">
                {getRoleLabel(invitation.role)}
              </span>
              <span className="hidden text-[13px] text-muted-foreground md:block">
                {invitation.created_at ? (
                  <LocalDateTime isoString={invitation.created_at} />
                ) : (
                  "—"
                )}
              </span>
              <span className="hidden md:block">
                {(() => {
                  const label = linkLabel(statuses[invitation.id]);
                  return (
                    <Badge variant={label.variant} title={label.title}>
                      {label.text}
                    </Badge>
                  );
                })()}
              </span>
              <span className="relative z-10 flex justify-end">
                <InvitationActionsMenu
                  employee={invitation}
                  isSelf={invitation.id === currentUserId}
                />
              </span>
            </DataListRow>
          ))}
        </DataList>
      )}
    </div>
  );
}
