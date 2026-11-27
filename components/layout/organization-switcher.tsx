"use client";

import { useState, useTransition } from "react";
import { Building2, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { switchOrganization } from "@/lib/actions/organizations";
import type { Membership } from "@/lib/organizations/active";
import { cn } from "@/lib/utils";

/**
 * The organizations block of the account menu: the ones this account
 * belongs to, the active one ticked, and a way to start another. Rendered
 * inside an open DropdownMenuContent.
 */
export function OrganizationMenuItems({ memberships, activeOrganizationId, onCreate }: { memberships: Membership[]; activeOrganizationId: string | null; onCreate: () => void }) {
  const [pending, startTransition] = useTransition();
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);

  const go = (organizationId: string) => {
    if (organizationId === activeOrganizationId) return;
    setSwitchingTo(organizationId);
    startTransition(async () => {
      const result = await switchOrganization(organizationId);
      // A redirect ends the action; only a refusal comes back here.
      if (result && !result.ok) {
        toast.error(result.error);
        setSwitchingTo(null);
      }
    });
  };

  return (
    <>
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Organizations</DropdownMenuLabel>
      {memberships.map((m) => {
        const active = m.organizationId === activeOrganizationId;
        return (
          <DropdownMenuItem
            key={m.organizationId}
            disabled={pending || !m.isActive}
            onSelect={(event) => {
              event.preventDefault();
              go(m.organizationId);
            }}
            className={cn(active && "bg-fill-subtle")}
          >
            <Building2 className="size-4" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{m.organizationName}</span>
              <span className="text-xs text-muted-foreground capitalize">
                {switchingTo === m.organizationId ? "Switching…" : m.isActive ? m.role : "Deactivated"}
              </span>
            </span>
            {active ? <Check className="size-4 text-muted-foreground" /> : null}
          </DropdownMenuItem>
        );
      })}
      <DropdownMenuItem onSelect={onCreate} disabled={pending}>
        <Plus className="size-4" />
        New organization
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}
