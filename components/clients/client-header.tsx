"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, ChevronDown, Globe, Mail, Pause, Pencil, Phone, Play, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { undoToast } from "@/components/shared/undo-toast";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteClient, setClientStatus } from "@/lib/actions/clients/clients";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { ClientManager, ClientStatus } from "@/lib/clients/types";
import type { ClientDetail } from "@/lib/supabase/queries/clients/clients";
import { ClientStatusBadge, HealthBadge } from "./badges";
import { CrewDialog } from "./crew-dialog";
import { EditClientDialog } from "./edit-client-dialog";

const MOVES: Record<ClientStatus, { to: ClientStatus; label: string; Icon: typeof Play }[]> = {
  prospect: [{ to: "active", label: "Mark active", Icon: Play }, { to: "archived", label: "Archive", Icon: Archive }],
  active: [{ to: "paused", label: "Pause", Icon: Pause }, { to: "archived", label: "Archive", Icon: Archive }],
  paused: [{ to: "active", label: "Resume", Icon: Play }, { to: "archived", label: "Archive", Icon: Archive }],
  archived: [{ to: "active", label: "Restore", Icon: ArchiveRestore }],
};

function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

/** A quiet pill under the name: email, phone, website. */
function Contact({ icon, children, href, label }: { icon: React.ReactNode; children: React.ReactNode; href: string; label: string }) {
  const external = href.startsWith("http");
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      aria-label={label}
      title={label}
      className="inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border bg-card px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&>svg]:size-3.5 [&>svg]:shrink-0"
    >
      {icon}
      <span className="truncate">{children}</span>
    </a>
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

  const website = client.website ? client.website.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0] : null;
  const websiteHref = client.website ? (/^https?:\/\//.test(client.website) ? client.website : `https://${client.website}`) : null;
  const subtitle = [client.services.join(" · "), client.contactName, client.location].filter(Boolean);

  return (
    <>
      <BreadcrumbLabel label={client.name} />
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-[min(100%,30rem)] flex-1 items-start gap-4">
          <div aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-2xl border bg-muted text-lg font-semibold tracking-tight text-muted-foreground max-sm:size-12 max-sm:text-base">
            {initials(client.name)}
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xl font-semibold tracking-tight max-sm:text-xl">
              <span className="min-w-0 break-words">{client.name}</span>
              <span className="flex items-center gap-1.5">
                <ClientStatusBadge status={client.status} />
                <HealthBadge status={client.healthStatus} score={client.healthScore} />
              </span>
            </h1>
            {subtitle.length > 0 ? (
              /* The dot sits before each part; the one that starts a wrapped line falls outside and is clipped. */
              <p className="overflow-hidden text-sm text-muted-foreground">
                <span className="-ml-4 flex flex-wrap items-center gap-y-0.5">
                  {subtitle.map((part, i) => (
                    <span key={i} className="relative pl-4 before:absolute before:top-1/2 before:left-1.5 before:size-1 before:-translate-y-1/2 before:rounded-full before:bg-border">
                      {part}
                    </span>
                  ))}
                </span>
              </p>
            ) : null}
            {client.email || client.phone || websiteHref ? (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {client.email ? <Contact icon={<Mail />} href={`mailto:${client.email}`} label={`Email ${client.email}`}>{client.email}</Contact> : null}
                {client.phone ? <Contact icon={<Phone />} href={`tel:${client.phone.replace(/\s+/g, "")}`} label={`Call ${client.phone}`}>{client.phone}</Contact> : null}
                {websiteHref ? <Contact icon={<Globe />} href={websiteHref} label={`Open ${client.website}`}>{website}</Contact> : null}
              </div>
            ) : null}
          </div>
        </div>
        <div data-page-actions className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          <>
            <Button variant="outline" onClick={() => setManagersOpen(true)} aria-label={`Crew of ${client.name}`} className="gap-2">
              {client.crew.length === 0 ? (
                <>
                  <Users data-icon="inline-start" />
                  {canManage ? "Add crew" : "No crew"}
                </>
              ) : (
                <>
                  <span className="-ml-1 flex -space-x-2" aria-hidden>
                    {client.crew.slice(0, 3).map((m) => (
                      <MemberAvatar key={m.id} userId={m.id} name={m.full_name} avatar={m.avatar} size="sm" className="-my-1" />
                    ))}
                  </span>
                  Crew · {client.crew.length}
                </>
              )}
            </Button>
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
                    Crew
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
        </div>
      </header>
      <EditClientDialog client={client} open={editOpen} onOpenChange={setEditOpen} />
      <CrewDialog client={client} candidates={candidates} canManage={canManage} open={managersOpen} onOpenChange={setManagersOpen} />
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
