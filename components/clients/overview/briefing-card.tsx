"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpenCheck, Check, ChevronRight, Pin, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Card, CardContent, CardTitleHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { markBriefingRead } from "@/lib/actions/clients/timeline";
import type { BrandKit } from "@/lib/clients/brand";
import { DISCIPLINE_LABEL, RULE_AUDIENCES, type RuleAudience } from "@/lib/clients/disciplines";
import { CHANNEL_PLATFORMS, DELIVERABLE_STAGES, type BriefingStatus, type ClientChannel, type ClientContact, type ClientRule, type Deliverable } from "@/lib/clients/model";
import { cn } from "@/lib/utils";

type Facts = { label: string; value: string }[];

/** What each discipline needs first, from the client's profile sections. */
export interface BriefingSections {
  technical: Facts;
  audience: Facts;
  content: Facts;
  business: Facts;
}

const platform = (key: string) => CHANNEL_PLATFORMS.find((p) => p.key === key)?.label ?? key;

function FactList({ facts }: { facts: Facts }) {
  if (!facts.length) return null;
  return (
    <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
      {facts.map((f) => (
        <div key={f.label} className="contents">
          <dt className="text-muted-foreground">{f.label}</dt>
          <dd className="break-words whitespace-pre-wrap">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Block({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        {title}
        {href ? (
          <Link href={href} className="inline-flex items-center gap-0.5 hover:text-foreground">
            Open <ChevronRight className="size-3" />
          </Link>
        ) : null}
      </h3>
      {children}
    </section>
  );
}

/**
 * The briefing: what this person needs to know before working on the
 * client, for their discipline (switchable). Pinned rules first; then the
 * brand, channels, technical facts or audience, whichever their work needs;
 * then their own deliverables this month. "I've read it" is asked again
 * whenever the brand kit or a pinned rule changes.
 */
export function BriefingCard({
  clientId,
  initialLens,
  status,
  rules,
  kit,
  logoNames,
  channels,
  sections,
  myDeliverables,
  primaryContact,
  base,
  compact = false,
  readers,
}: {
  clientId: string;
  initialLens: RuleAudience;
  status: BriefingStatus;
  rules: ClientRule[];
  kit: BrandKit;
  logoNames: string[];
  channels: ClientChannel[];
  sections: BriefingSections;
  myDeliverables: Deliverable[];
  primaryContact: ClientContact | null;
  base: string;
  /** The short version for the Overview's side column: rules, brand and voice, then who has read it. */
  compact?: boolean;
  /** The crew and whether each has read the latest briefing. */
  readers?: { id: string; name: string; avatar: unknown | null; upToDate: boolean }[];
}) {
  const router = useRouter();
  const [lens, setLens] = useState<RuleAudience>(initialLens);
  const [pending, startTransition] = useTransition();
  // Pinned rules always; then the ones for everyone and for this discipline.
  const shownRules = rules.filter((r) => r.pinned || r.discipline === "everyone" || lens === "everyone" || r.discipline === lens).slice(0, compact ? 6 : 10);

  const read = () =>
    startTransition(async () => {
      const result = await markBriefingRead(clientId);
      if (!result.ok) toast.error(result.error);
      else toast.success("Thanks. You'll be asked again when the brand or a pinned rule changes.");
      router.refresh();
    });

  const showBrand = lens === "everyone" || lens === "design" || lens === "content" || lens === "social";
  const showVoice = lens === "everyone" || lens === "content" || lens === "social" || lens === "design";
  const showChannels = lens === "everyone" || lens === "social" || lens === "ads" || lens === "account";
  const showTech = !compact && lens === "dev";
  const showAudience = !compact && (lens === "ads" || lens === "content" || lens === "social");
  const showContact = !compact && lens === "account";

  return (
    <Card className={cn(!status.upToDate && "ring-1 ring-warn/40 bg-[linear-gradient(180deg,color-mix(in_oklab,var(--color-warn)_7%,transparent),transparent_120px)]")}>
      <CardTitleHeader
        title="Briefing"
        aside={
          <Select value={lens} onValueChange={(v) => setLens(v as RuleAudience)}>
            <SelectTrigger size="sm" className={compact ? "w-32" : "w-40"} aria-label="Briefing for"><SelectValue /></SelectTrigger>
            <SelectContent>
              {RULE_AUDIENCES.map((a) => <SelectItem key={a} value={a}>{a === "everyone" ? "Everyone's" : `For ${DISCIPLINE_LABEL[a]}`}</SelectItem>)}
            </SelectContent>
          </Select>
        }
      />
      <CardContent className="flex flex-col gap-5">
        {!status.upToDate ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warn/10 px-3.5 py-2.5 ring-1 ring-inset ring-warn/30">
            <BookOpenCheck className="size-4 shrink-0 text-warn" aria-hidden />
            <p className="min-w-0 flex-1 text-[13px]">
              {status.readAt ? "The brand kit or a pinned rule changed since you last read this." : "You haven't read this client's briefing yet."} Have a look, then confirm.
            </p>
            <Button size="sm" onClick={read} disabled={pending}>
              <Check data-icon="inline-start" />
              I&apos;ve read it
            </Button>
          </div>
        ) : null}

        <Block title="Rules" href={compact ? undefined : `${base}/guide#rules`}>
          {shownRules.length ? (
            <ul className="flex flex-col gap-1.5">
              {shownRules.map((r) => (
                <li key={r.id} className="flex items-start gap-2 text-sm">
                  {r.pinned ? <Pin className="mt-0.5 size-3.5 shrink-0 text-info" aria-label="Pinned" /> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong" aria-hidden />}
                  <span className="min-w-0">
                    {r.body}
                    {r.discipline !== "everyone" ? <span className="ml-1.5 text-xs text-muted-foreground">{DISCIPLINE_LABEL[r.discipline]}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">No rules yet. Add preferences and no-gos on the Guide tab, or save one from an update.</p>
          )}
        </Block>

        {showBrand ? (
          <Block title="Brand" href={compact ? undefined : `${base}/guide#brand`}>
            {kit.colors.length || kit.fonts.length || logoNames.length || kit.imagery ? (
              <div className="flex flex-col gap-2">
                {kit.colors.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {kit.colors.slice(0, 10).map((c) => (
                      <span key={c.hex} className="flex items-center gap-1.5 rounded-md py-0.5 pr-2 pl-0.5 text-xs ring-1 ring-inset ring-edge" title={c.name ?? c.hex}>
                        <span className="size-4 rounded" style={{ background: c.hex }} aria-hidden />
                        <span className="font-mono">{c.hex}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
                {!compact && kit.fonts.length ? <p className="text-[13px]"><span className="text-muted-foreground">Type: </span>{kit.fonts.map((f) => `${f.name}${f.usage ? ` (${f.usage})` : ""}`).join(", ")}</p> : null}
                {!compact && logoNames.length ? <p className="text-[13px]"><span className="text-muted-foreground">Logos: </span>{logoNames.join(", ")}</p> : null}
                {!compact && kit.imagery ? <p className="text-[13px] whitespace-pre-wrap"><span className="text-muted-foreground">Look: </span>{kit.imagery}</p> : null}
              </div>
            ) : (
              <p className="text-[13px] text-muted-foreground">No brand kit yet: logos, colours and fonts go on the Guide tab.</p>
            )}
          </Block>
        ) : null}

        {showVoice && (kit.voice.summary || kit.voice.do.length || kit.voice.dont.length) ? (
          <Block title="Voice">
            {kit.voice.summary ? <p className="text-sm">{kit.voice.summary}</p> : null}
            {kit.voice.do.length || kit.voice.dont.length ? (
              <ul className="flex flex-col gap-1 text-[13px]">
                {kit.voice.do.slice(0, 4).map((line, i) => <li key={`d${i}`} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-ok" aria-hidden />{line}</li>)}
                {kit.voice.dont.slice(0, 4).map((line, i) => <li key={`n${i}`} className="flex gap-2"><X className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden />{line}</li>)}
              </ul>
            ) : null}
          </Block>
        ) : null}

        {!compact && showChannels && channels.length ? (
          <Block title="Channels" href={compact ? undefined : `${base}/guide#people`}>
            <ul className="flex flex-wrap gap-1.5">
              {channels.map((c) => (
                <li key={c.id}>
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noreferrer" className="flex h-7 items-center rounded-md px-2 text-xs ring-1 ring-inset ring-edge hover:bg-fill-hover">
                      {platform(c.platform)}{c.handle ? ` @${c.handle.replace(/^@/, "")}` : ""}
                    </a>
                  ) : (
                    <span className="flex h-7 items-center rounded-md px-2 text-xs ring-1 ring-inset ring-edge">{platform(c.platform)}{c.handle ? ` @${c.handle.replace(/^@/, "")}` : ""}</span>
                  )}
                </li>
              ))}
            </ul>
          </Block>
        ) : null}

        {showTech ? (
          <Block title="Technical" href={compact ? undefined : `${base}/guide#technical`}>
            {sections.technical.length ? <FactList facts={sections.technical} /> : <p className="text-[13px] text-muted-foreground">No technical notes yet (platforms, hosting, tools).</p>}
          </Block>
        ) : null}

        {showAudience && (sections.audience.length || sections.content.length) ? (
          <Block title="Audience and content" href={compact ? undefined : `${base}/guide#audience`}>
            <FactList facts={[...sections.audience, ...sections.content]} />
          </Block>
        ) : null}

        {!compact && lens === "everyone" && sections.business.length ? (
          <Block title="The business" href={compact ? undefined : `${base}/guide#business`}>
            <FactList facts={sections.business} />
          </Block>
        ) : null}

        {showContact && primaryContact ? (
          <Block title="Main contact" href={`${base}/guide#people`}>
            <p className="text-sm">
              {primaryContact.name}
              {primaryContact.role ? <span className="text-muted-foreground"> · {primaryContact.role}</span> : null}
            </p>
            {primaryContact.notes ? <p className="text-[13px] text-muted-foreground">{primaryContact.notes}</p> : null}
          </Block>
        ) : null}

        {myDeliverables.length ? (
          <Block title="Your work this month" href={compact ? undefined : `${base}/work`}>
            <ul className="flex flex-col divide-y divide-edge rounded-lg ring-1 ring-inset ring-edge">
              {myDeliverables.slice(0, 6).map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Link href={`/tasks?task=${d.id}`} className="min-w-0 flex-1 truncate hover:underline underline-offset-4">{d.title}</Link>
                  <span className="shrink-0 text-xs text-muted-foreground">{DELIVERABLE_STAGES.find((s) => s.key === d.stage)?.label}</span>
                  {d.dueDate ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{new Date(`${d.dueDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span> : null}
                </li>
              ))}
            </ul>
          </Block>
        ) : null}

        {compact && readers?.length ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-edge pt-3 text-xs text-muted-foreground">
            <span className="flex -space-x-1.5">
              {readers.map((r) => (
                <span key={r.id} title={`${r.name}: ${r.upToDate ? "read it" : "not yet"}`} className={cn("rounded-full ring-2 ring-card", !r.upToDate && "opacity-35 grayscale")}>
                  <MemberAvatar userId={r.id} name={r.name} avatar={r.avatar} size="xs" />
                </span>
              ))}
            </span>
            <span className="min-w-0 flex-1">
              {readers.every((r) => r.upToDate)
                ? "Everyone has read it"
                : `Not read yet: ${readers.filter((r) => !r.upToDate).map((r) => r.name.split(" ")[0]).join(", ")}`}
            </span>
            <Link href={`${base}/guide`} className="inline-flex items-center gap-0.5 text-foreground/80 hover:text-foreground">
              Full guide <ChevronRight className="size-3" />
            </Link>
          </div>
        ) : null}

        {!compact && status.upToDate && status.readAt ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Check className="size-3.5 text-ok" aria-hidden />
            You read the latest briefing on {new Date(status.readAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
