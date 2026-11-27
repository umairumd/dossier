"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Globe, KeyRound, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { Field, FieldRow } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { removeClientChannel, saveClientChannel, type ChannelInput } from "@/lib/actions/clients/knowledge";
import { CHANNEL_PLATFORMS, type ClientChannel } from "@/lib/clients/model";

type Draft = ChannelInput & { id: string | null; openedAt: string | null };

export const platformLabel = (key: string) => CHANNEL_PLATFORMS.find((p) => p.key === key)?.label ?? "Other";

/** Short initials as the channel's mark (no brand logos). */
function Mark({ platform }: { platform: string }) {
  if (platform === "website") return <Globe className="size-4" aria-hidden />;
  const label = platformLabel(platform);
  return <span className="text-[11px] font-semibold">{platform === "google_business" ? "G" : platform === "linkedin" ? "in" : label.slice(0, 2)}</span>;
}

export function ChannelMark({ platform }: { platform: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground ring-1 ring-inset ring-edge" aria-hidden>
      <Mark platform={platform} />
    </span>
  );
}

/** Where the client lives online: one row per account, with the login (by name) from the vault. */
export function ChannelsCard({
  clientId,
  channels,
  vaultEntries,
}: {
  clientId: string;
  channels: ClientChannel[];
  /** Only for people who may open the vault; null otherwise. */
  vaultEntries: { id: string; label: string }[] | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      if (!draft) return;
      const { id, openedAt, ...input } = draft;
      const result = await saveClientChannel(clientId, id, input, openedAt);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(id ? "Channel saved." : "Channel added.");
      setDraft(null);
      router.refresh();
    });

  const remove = (channel: ClientChannel) =>
    startTransition(async () => {
      const result = await removeClientChannel(clientId, channel.id);
      if (!result.ok) toast.error(result.error);
      else toast.success("Channel removed.");
      router.refresh();
    });

  return (
    <Card>
      <CardTitleHeader
        title="Channels"
        aside={
          <Button size="sm" variant="outline" onClick={() => setDraft({ id: null, openedAt: null, platform: "instagram", handle: "", url: "", cadence: "", notes: "", vaultEntryId: null })}>
            <Plus data-icon="inline-start" />
            Add channel
          </Button>
        }
      />
      <CardContent>
        {channels.length === 0 ? (
          <p className="text-sm text-muted-foreground">No channels yet. Add the client&apos;s social accounts and website so everyone posts to the right ones.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-edge">
            {channels.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <ChannelMark platform={c.platform} />
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2 text-sm">
                    <span className="font-medium">{platformLabel(c.platform)}</span>
                    {c.handle ? <span className="truncate text-muted-foreground">@{c.handle.replace(/^@/, "")}</span> : null}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                    {c.cadence ? <span>{c.cadence}</span> : null}
                    {c.vaultEntryLabel ? (
                      <span className="flex items-center gap-1">
                        <KeyRound className="size-3" aria-hidden />
                        {c.vaultEntryLabel}
                      </span>
                    ) : null}
                    {c.notes ? <span className="truncate">{c.notes}</span> : null}
                  </p>
                </div>
                {c.url ? (
                  <Button asChild variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground">
                    <a href={c.url} target="_blank" rel="noreferrer" aria-label={`Open ${platformLabel(c.platform)}`} title="Open">
                      <ExternalLink />
                    </a>
                  </Button>
                ) : null}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label="Channel actions" title="More" className="shrink-0 text-muted-foreground" disabled={pending}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setDraft({ id: c.id, openedAt: c.updatedAt, platform: c.platform, handle: c.handle ?? "", url: c.url ?? "", cadence: c.cadence ?? "", notes: c.notes ?? "", vaultEntryId: c.vaultEntryId })}>Edit</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => remove(c)}>Remove</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => (open ? null : setDraft(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit channel" : "Add a channel"}</DialogTitle>
            <DialogDescription>Deliverable plans can say which channels they publish to.</DialogDescription>
          </DialogHeader>
          {draft ? (
            <DialogBody>
              <FieldRow>
                <Field label="Platform" htmlFor="channel-platform" required>
                  <Select value={draft.platform} onValueChange={(v) => setDraft({ ...draft, platform: v })}>
                    <SelectTrigger id="channel-platform" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CHANNEL_PLATFORMS.map((p) => <SelectItem key={p.key} value={p.key}>{p.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Handle" htmlFor="channel-handle">
                  <Input id="channel-handle" value={draft.handle} maxLength={120} placeholder="brandname" onChange={(e) => setDraft({ ...draft, handle: e.target.value })} />
                </Field>
              </FieldRow>
              <Field label="Link" htmlFor="channel-url">
                <Input id="channel-url" value={draft.url} maxLength={500} placeholder="https://instagram.com/…" onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
              </Field>
              <Field label="Posting" htmlFor="channel-cadence" hint="How often, and when. e.g. 3 posts a week, Mon/Wed/Fri 10am.">
                <Input id="channel-cadence" value={draft.cadence} maxLength={120} onChange={(e) => setDraft({ ...draft, cadence: e.target.value })} />
              </Field>
              {vaultEntries ? (
                <Field label="Login" htmlFor="channel-vault" hint="The vault entry for this account. Only its name shows here.">
                  <Select value={draft.vaultEntryId ?? "none"} onValueChange={(v) => setDraft({ ...draft, vaultEntryId: v === "none" ? null : v })}>
                    <SelectTrigger id="channel-vault" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {vaultEntries.map((v) => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}
              <Field label="Notes" htmlFor="channel-notes">
                <Textarea id="channel-notes" value={draft.notes} rows={2} maxLength={1000} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
              </Field>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={pending}>Cancel</Button>
            <Button onClick={save} disabled={pending}>{pending ? "Saving…" : draft?.id ? "Save" : "Add channel"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
