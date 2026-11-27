"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Briefcase, MoreHorizontal, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { DataList, DataListRow } from "@/components/shared/data-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSearchInput } from "@/components/shared/filter-toolbar";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { undoToast } from "@/components/shared/undo-toast";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { setClientStatus } from "@/lib/actions/clients/clients";
import { formatDaysAgoShort } from "@/lib/helpers/dates";
import type { ClientRow, ClientStatus } from "@/lib/clients/types";
import { HealthBadge } from "./badges";

const COLUMNS = "minmax(0,1.6fr) minmax(0,1.2fr) minmax(0,1fr) 7rem 6rem 2.5rem";

export function ClientList({ clients, status, canManage, phoneAction }: { clients: ClientRow[]; status: ClientStatus; canManage: boolean; phoneAction?: ReactNode }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => [c.name, c.contactName, c.location, ...c.services, ...c.managers.map((m) => m.full_name)].some((v) => v?.toLowerCase().includes(q)));
  }, [clients, query]);

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar trailing={phoneAction} active={query ? 1 : 0}>
        <FilterSearchInput value={query} onChange={setQuery} placeholder="Search clients, services, managers…" />
      </ListToolbar>
      {rows.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="size-5" />}
          title={query ? "No clients match." : `No ${status === "archived" ? "archived" : status} clients.`}
          description={query ? "Try another word." : status === "active" ? "A client moves here when its status is set to Active." : undefined}
        />
      ) : (
        <DataList columns={COLUMNS} header={["Client", "Services", "Account managers", "Health", "Last activity", ""]}>
          {rows.map((client) => (
            <DataListRow key={client.id} href={`/clients/${client.id}`} label={`Open ${client.name}`}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{client.name}</span>
                <span className="truncate text-[13px] text-muted-foreground">
                  {[client.contactName, client.location].filter(Boolean).join(" · ") || client.currency}
                </span>
              </span>
              <span className="truncate text-[13px] text-muted-foreground max-md:hidden">{client.services.join(", ") || "—"}</span>
              <span className="hidden items-center gap-1 md:flex">
                {client.managers.length === 0 ? (
                  <span className="text-[13px] text-muted-foreground">Unassigned</span>
                ) : (
                  client.managers.slice(0, 4).map((m) => <MemberAvatar key={m.id} userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" />)
                )}
              </span>
              <span className="flex justify-end md:justify-start">
                <HealthBadge status={client.healthStatus} score={client.healthScore} />
              </span>
              <span className="hidden text-[13px] text-muted-foreground md:block">
                {client.overdueInvoices > 0 ? <span className="text-danger">{client.overdueInvoices} overdue</span> : (formatDaysAgoShort(client.lastActivityAt) ?? "—")}
              </span>
              <span className="relative z-10 hidden justify-end md:flex">{canManage ? <ClientRowMenu client={client} /> : null}</span>
            </DataListRow>
          ))}
        </DataList>
      )}
    </div>
  );
}

const MOVES: Partial<Record<ClientStatus, { to: ClientStatus; label: string; icon: ReactNode }[]>> = {
  prospect: [{ to: "active", label: "Mark active", icon: <Play className="size-4" /> }, { to: "archived", label: "Archive", icon: <Archive className="size-4" /> }],
  active: [{ to: "paused", label: "Pause", icon: <Pause className="size-4" /> }, { to: "archived", label: "Archive", icon: <Archive className="size-4" /> }],
  paused: [{ to: "active", label: "Resume", icon: <Play className="size-4" /> }, { to: "archived", label: "Archive", icon: <Archive className="size-4" /> }],
  archived: [{ to: "active", label: "Restore", icon: <ArchiveRestore className="size-4" /> }],
};

function ClientRowMenu({ client }: { client: ClientRow }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const moves = MOVES[client.status] ?? [];
  const move = (to: ClientStatus, label: string) => {
    startTransition(async () => {
      const result = await setClientStatus(client.id, to);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      undoToast(`${client.name}: ${label.toLowerCase()}.`, async () => {
        const back = await setClientStatus(client.id, client.status);
        if (back.ok) router.refresh();
        return back;
      });
    });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${client.name}`}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {moves.map((m) => (
          <DropdownMenuItem key={m.to} onSelect={() => move(m.to, m.label)}>
            {m.icon}
            {m.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
