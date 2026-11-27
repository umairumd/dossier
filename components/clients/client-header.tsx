"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, ChevronDown, Globe, Mail, MapPin, Pause, Pencil, Phone, Play, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { PageHeader } from "@/components/shared/page-header";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { undoToast } from "@/components/shared/undo-toast";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteClient, setClientStatus } from "@/lib/actions/clients/clients";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { ClientManager, ClientStatus } from "@/lib/clients/types";
import type { ClientDetail } from "@/lib/supabase/queries/clients/clients";
import { ClientStatusBadge, HealthBadge } from "./badges";
import { ClientManagersDialog } from "./client-managers-dialog";
import { EditClientDialog } from "./edit-client-dialog";

const MOVES: Record<ClientStatus, { to: ClientStatus; label: string; Icon: typeof Play }[]> = {
  prospect: [{ to: "active", label: "Mark active", Icon: Play }, { to: "archived", label: "Archive", Icon: Archive }],
  active: [{ to: "paused", label: "Pause", Icon: Pause }, { to: "archived", label: "Archive", Icon: Archive }],
  paused: [{ to: "active", label: "Resume", Icon: Play }, { to: "archived", label: "Archive", Icon: Archive }],
  archived: [{ to: "active", label: "Restore", Icon: ArchiveRestore }],
};

function Fact({ icon, children, href }: { icon: React.ReactNode; children: React.ReactNode; href?: string }) {
  const inner = (
    <span className="inline-flex items-center gap-1.5">
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
  return href ? (
    <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="min-w-0 hover:text-foreground hover:underline underline-offset-4">
      {inner}
    </a>
  ) : (
    <span className="min-w-0">{inner}</span>
  );
}

/** The top of a client's page: who they are, their state, and the controls. */
export function ClientHeader({ client, candidates, canManage, leader }: { client: ClientDetail; candidates: ClientManager[]; canManage: boolean; leader: boolean }) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [managersOpen, setManagersOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const move = (to: ClientStatus, label: string) =>
    startTransition(async () => {
      const result = await setClientStatus(client.id, to);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      undoToast(`${label} done.`, async () => {
        const back = await setClientStatus(client.id, client.status);
        if (back.ok) router.refresh();
        return back;
      });
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteClient(client.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${client.name} deleted.`);
      router.push("/clients");
    });

  const website = client.website ? client.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : null;

  return (
    <>
      <BreadcrumbLabel label={client.name} />
      <PageHeader
        title={
          <>
            <span className="truncate">{client.name}</span>
            <ClientStatusBadge status={client.status} />
            <HealthBadge status={client.healthStatus} score={client.healthScore} />
          </>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {client.services.length > 0 ? <span>{client.services.join(" · ")}</span> : null}
            {client.contactName ? <span>{client.contactName}</span> : null}
            {client.email ? <Fact icon={<Mail className="size-3.5" />} href={`mailto:${client.email}`}>{client.email}</Fact> : null}
            {client.phone ? <Fact icon={<Phone className="size-3.5" />} href={`tel:${client.phone}`}>{client.phone}</Fact> : null}
            {website ? <Fact icon={<Globe className="size-3.5" />} href={client.website ?? undefined}>{website}</Fact> : null}
            {client.location ? <Fact icon={<MapPin className="size-3.5" />}>{client.location}</Fact> : null}
          </span>
        }
        action={
          <>
            <button
              type="button"
              onClick={() => (canManage ? setManagersOpen(true) : undefined)}
              disabled={!canManage}
              className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground outline-none transition-colors enabled:hover:bg-fill-hover enabled:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
              aria-label="Account managers"
            >
              {client.managers.length === 0 ? (
                <>
                  <Users className="size-4" />
                  {canManage ? "Assign managers" : "Unassigned"}
                </>
              ) : (
                <>
                  <span className="flex -space-x-1.5">
                    {client.managers.slice(0, 4).map((m) => (
                      <MemberAvatar key={m.id} userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" className="ring-2 ring-background" />
                    ))}
                  </span>
                  <span className="max-sm:hidden">{client.managers.map((m) => m.full_name.split(" ")[0]).join(", ")}</span>
                </>
              )}
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Pencil data-icon="inline-start" />
                  Edit
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil className="size-4" />
                  Edit details
                </DropdownMenuItem>
                {canManage ? (
                  <DropdownMenuItem onSelect={() => setManagersOpen(true)}>
                    <Users className="size-4" />
                    Account managers
                  </DropdownMenuItem>
                ) : null}
                {canManage ? <DropdownMenuSeparator /> : null}
                {canManage
                  ? MOVES[client.status].map(({ to, label, Icon }) => (
                      <DropdownMenuItem key={to} onSelect={() => move(to, label)}>
                        <Icon className="size-4" />
                        {label}
                      </DropdownMenuItem>
                    ))
                  : null}
                {leader ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
                      <Trash2 className="size-4" />
                      Delete client…
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      <EditClientDialog client={client} open={editOpen} onOpenChange={setEditOpen} />
      {canManage ? <ClientManagersDialog client={client} candidates={candidates} open={managersOpen} onOpenChange={setManagersOpen} /> : null}
      <AlertDialog open={deleteOpen} onOpenChange={(o) => (o ? null : setDeleteOpen(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {client.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The intake, feedback, vault, invoices, documents and files go with it, for good. Archive instead if you may need it again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={(e) => { e.preventDefault(); remove(); }}>
              {pending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
