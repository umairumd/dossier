"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AiStar } from "@/components/hiring/ai-review";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { generateRoleBrief, listBriefDocs, saveRoleBrief } from "@/lib/actions/admin/hiring-ai";
import { BRIEF_LIMITS, EMPTY_BRIEF, ROLE_LEVELS, TRACK_POSITIONS, isBriefEmpty, type RoleBrief, type RoleLevel, type TrackPosition } from "@/lib/ai/role-brief";
import { cn } from "@/lib/utils";

type Doc = { id: string; kind: string; title: string; designation: string | null; match?: boolean };
type DraftTrack = { mustHaves: string; budget: string };
type Draft = Omit<RoleBrief, "mustHaves" | "niceToHaves" | "redFlags" | "tracks"> & { mustHaves: string; niceToHaves: string; redFlags: string; tracks: Record<TrackPosition, DraftTrack> };

const TRACK_COPY: Record<TrackPosition, { title: string; note: string; needsPlaceholder: string; payPlaceholder: string }> = {
  internship: {
    title: "Interns",
    note: "Judged on potential. Leave “needs” empty and the job's must-haves count as things they'll learn.",
    needsPlaceholder: "Basic Google Sheets\nInterest in sales\nCan commit 3 months",
    payPlaceholder: "Stipend, e.g. PKR 15,000 – 20,000",
  },
  part_time: {
    title: "Part-timers",
    note: "Judged at the role's level. Leave “needs” empty to use the job's must-haves.",
    needsPlaceholder: "Free 4 hours a day\nSame tools as the job",
    payPlaceholder: "Budget, e.g. PKR 20,000 – 30,000",
  },
};

const KIND_LABEL: Record<string, string> = { jd: "JD", sop: "SOP", guide: "Guide" };
const toDraft = (brief: RoleBrief): Draft => ({
  ...brief,
  mustHaves: brief.mustHaves.join("\n"),
  niceToHaves: brief.niceToHaves.join("\n"),
  redFlags: brief.redFlags.join("\n"),
  tracks: Object.fromEntries(TRACK_POSITIONS.map((position) => [position, { mustHaves: (brief.tracks[position]?.mustHaves ?? []).join("\n"), budget: brief.tracks[position]?.budget ?? "" }])) as Draft["tracks"],
});
const fromDraft = (draft: Draft, positions: string[]): RoleBrief => ({
  ...draft,
  mustHaves: draft.mustHaves.split("\n"),
  niceToHaves: draft.niceToHaves.split("\n"),
  redFlags: draft.redFlags.split("\n"),
  // Only the positions the role takes; normalizeBrief drops empty ones.
  tracks: Object.fromEntries(TRACK_POSITIONS.filter((position) => positions.includes(position)).map((position) => [position, { mustHaves: draft.tracks[position].mustHaves.split("\n"), budget: draft.tracks[position].budget }])),
});

/** Words from a title worth matching documents on ("Assistant HR" → "hr"; "SEO Expert" → "seo"). */
function keywords(title: string): string[] {
  const skip = new Set(["assistant", "expert", "executive", "officer", "specialist", "senior", "junior", "lead", "the", "and", "remote", "intern", "internship"]);
  return title.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 2 && !skip.has(word));
}

/** Documents that look like this role's (by title or JD designation) first. */
function withMatches(docs: Doc[], title: string): Doc[] {
  const words = keywords(title);
  const score = (doc: Doc) => {
    const text = `${doc.title} ${doc.designation ?? ""}`.toLowerCase();
    return words.filter((word) => new RegExp(`\\b${word}\\b`).test(text)).length;
  };
  // Only the closest documents: "Business Developer" matches its own JD, not the Web Developer one.
  const best = Math.max(0, ...docs.map(score));
  return docs.map((doc) => ({ ...doc, match: best > 0 && score(doc) === best })).sort((a, b) => Number(b.match) - Number(a.match) || a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title));
}

/**
 * The role's AI brief: what every AI review of its applicants is judged
 * against. Pick the role's JD and SOPs from the Handbook, Generate a draft
 * (one AI call), edit it, save. Opens from the role page (and from an
 * applicant's review, ?brief=1).
 */
export function RoleBriefButton({
  openingId,
  title,
  positionTypes,
  brief,
  updatedAt,
  docIds,
}: {
  openingId: string;
  title: string;
  positionTypes: string[];
  brief: RoleBrief | null;
  updatedAt: string | null;
  docIds: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(params.get("brief") === "1");
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [picked, setPicked] = useState<string[]>(docIds);
  const [draft, setDraft] = useState<Draft>(toDraft(brief ?? EMPTY_BRIEF));
  const [generating, startGenerating] = useTransition();
  const [saving, startSaving] = useTransition();
  const has = !isBriefEmpty(brief);
  // The fields show once there's something to edit: a saved brief, a generated draft, or "write it myself".
  const [editing, setEditing] = useState(has);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    if (!open || docs) return;
    listBriefDocs().then((result) => {
      const list = withMatches(result.ok ? result.docs : [], title);
      setDocs(list);
      // Documents that look like this role's are ticked when nothing was picked before.
      if (!has) setPicked((current) => (current.length ? current : list.filter((doc) => doc.match).slice(0, 4).map((doc) => doc.id)));
    });
  }, [open, docs, title, has]);
  const sorted = docs ?? [];

  function change(next: boolean) {
    setOpen(next);
    if (!next && params.get("brief")) router.replace(pathname, { scroll: false });
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const setTrack = (position: TrackPosition, key: keyof DraftTrack, value: string) =>
    setDraft((current) => ({ ...current, tracks: { ...current.tracks, [position]: { ...current.tracks[position], [key]: value } } }));
  const tracks = TRACK_POSITIONS.filter((position) => positionTypes.includes(position));

  function generate() {
    startGenerating(async () => {
      const result = await generateRoleBrief(openingId, picked);
      if (!result.ok) return void toast.error(result.error);
      // A fresh draft, keeping the pay the team already entered (the AI leaves pay out).
      setDraft((current) => {
        const next = toDraft(result.brief);
        return {
          ...next,
          budget: current.budget,
          tracks: Object.fromEntries(TRACK_POSITIONS.map((position) => [position, { ...next.tracks[position], budget: current.tracks[position].budget }])) as Draft["tracks"],
        };
      });
      setEditing(true);
      setChoosing(false);
      toast.success("Draft ready. Check it, then save.");
    });
  }

  function save() {
    startSaving(async () => {
      const result = await saveRoleBrief(openingId, fromDraft(draft, positionTypes), picked);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Brief saved. New reviews use it.");
      change(false);
      router.refresh();
    });
  }

  const busy = generating || saving;

  const pickedDocs = sorted.filter((doc) => picked.includes(doc.id));
  const showList = choosing || (docs !== null && picked.length === 0);

  return (
    <>
      <Button variant="outline" onClick={() => change(true)}>
        <AiStar className="size-3.5" />
        AI brief
        <span className={cn("size-1.5 rounded-full", has ? "bg-ok" : "bg-warn")} aria-label={has ? "set" : "not set"} />
      </Button>
      <Sheet open={open} onOpenChange={change}>
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl" onOpenAutoFocus={(event) => event.preventDefault()}>
          <SheetHeader className="gap-0.5 border-b border-line">
            <SheetTitle className="flex items-center gap-2">
              <AiStar />
              AI brief · {title}
            </SheetTitle>
            <SheetDescription className="text-[12.5px]">
              What reviews judge applicants against{updatedAt ? ` · saved ${formatDistanceToNow(new Date(updatedAt), { addSuffix: true })}` : ""}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 py-5 [scrollbar-width:thin]">
            {/* Source: the role's documents, then one button. The list folds away once picked. */}
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] text-muted-foreground">From the Handbook</span>
                {!showList && docs && (
                  <button type="button" onClick={() => setChoosing(true)} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                    Change
                  </button>
                )}
              </div>
              {docs === null ? (
                <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Loading…
                </span>
              ) : showList ? (
                <div className="flex max-h-60 flex-col overflow-y-auto rounded-lg ring-1 ring-edge [scrollbar-width:thin]">
                  {sorted.length === 0 ? (
                    <span className="p-3 text-[13px] text-muted-foreground">No published JDs or SOPs yet. Generate works from the role&apos;s details.</span>
                  ) : (
                    sorted.map((doc) => (
                      <label key={doc.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px] hover:bg-fill-subtle">
                        <Checkbox
                          checked={picked.includes(doc.id)}
                          disabled={!picked.includes(doc.id) && picked.length >= 8}
                          onCheckedChange={(checked) => setPicked((current) => (checked === true ? [...current, doc.id] : current.filter((id) => id !== doc.id)))}
                        />
                        <span className="min-w-0 flex-1 truncate">{doc.title}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{KIND_LABEL[doc.kind] ?? doc.kind}</span>
                      </label>
                    ))
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {pickedDocs.map((doc) => (
                    <span key={doc.id} className="rounded-md bg-fill-subtle px-2 py-1 text-[12.5px]">
                      {doc.title}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-3 pt-1">
                <Button variant="outline" size="sm" onClick={generate} disabled={busy || docs === null}>
                  {generating ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <AiStar className="size-3.5" />}
                  {generating ? "Writing…" : editing ? "Generate again" : "Generate brief"}
                </Button>
                {!editing && (
                  <button type="button" onClick={() => setEditing(true)} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                    or write it yourself
                  </button>
                )}
              </div>
            </section>

            {editing && (
              <>
                <section className="flex flex-col gap-4 border-t border-line pt-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Level">
                      <Select value={draft.level} onValueChange={(value) => set("level", value as RoleLevel)}>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(ROLE_LEVELS) as RoleLevel[]).map((level) => (
                            <SelectItem key={level} value={level}>
                              {ROLE_LEVELS[level]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Budget" aside="optional">
                      <Input value={draft.budget} maxLength={BRIEF_LIMITS.budget} placeholder="PKR 35,000 – 50,000" onChange={(event) => set("budget", event.target.value)} />
                    </Field>
                  </div>
                  <Field label="The job">
                    <Area value={draft.summary} max={BRIEF_LIMITS.summary} placeholder="Two or three sentences on the day-to-day" onChange={(value) => set("summary", value)} />
                  </Field>
                  <Field label="Must-haves" aside="one per line">
                    <Area value={draft.mustHaves} placeholder={"What they need on day one, for this level"} onChange={(value) => set("mustHaves", value)} />
                  </Field>
                  <Field label="Nice to have" aside="one per line">
                    <Area value={draft.niceToHaves} placeholder="What makes someone stand out" onChange={(value) => set("niceToHaves", value)} />
                  </Field>
                  <Field label="Red flags" aside="one per line">
                    <Area value={draft.redFlags} placeholder="Real warning signs for this role" onChange={(value) => set("redFlags", value)} />
                  </Field>
                  <Field label="What good looks like">
                    <Area value={draft.goodSigns} max={BRIEF_LIMITS.goodSigns} placeholder="The evidence to look for in answers and CVs" onChange={(value) => set("goodSigns", value)} />
                  </Field>
                </section>

                {tracks.map((position) => (
                  <section key={position} className="flex flex-col gap-3 border-t border-line pt-5">
                    <div className="flex flex-col gap-0.5">
                      <h3 className="text-[13px] font-medium">{TRACK_COPY[position].title}</h3>
                      <p className="text-xs text-muted-foreground">{TRACK_COPY[position].note}</p>
                    </div>
                    <Field label="Needs" aside="one per line">
                      <Area value={draft.tracks[position].mustHaves} placeholder={TRACK_COPY[position].needsPlaceholder} onChange={(value) => setTrack(position, "mustHaves", value)} />
                    </Field>
                    <Field label={position === "internship" ? "Stipend" : "Budget"} aside="optional">
                      <Input value={draft.tracks[position].budget} maxLength={BRIEF_LIMITS.budget} placeholder={TRACK_COPY[position].payPlaceholder} onChange={(event) => setTrack(position, "budget", event.target.value)} />
                    </Field>
                  </section>
                ))}
                <p className="text-xs text-muted-foreground">Pay is only judged against the budget for the position someone applied for. Red flags and what good looks like apply to everyone.</p>
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
            <Button variant="ghost" onClick={() => change(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy || !editing}>
              {saving && <Loader2 data-icon="inline-start" className="animate-spin" />}
              Save brief
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function Field({ label, aside, children }: { label: string; aside?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-[13px]">
        {label}
        {aside && <span className="font-normal text-muted-foreground">· {aside}</span>}
      </Label>
      {children}
    </div>
  );
}

/** A text box that grows with its text, so short lists stay short. */
function Area({ value, placeholder, max, onChange }: { value: string; placeholder: string; max?: number; onChange: (value: string) => void }) {
  return <Textarea rows={2} value={value} maxLength={max} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="min-h-16 [field-sizing:content]" />;
}
