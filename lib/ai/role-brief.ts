// A role's evaluation brief: what the AI review judges applicants against.
// Written once per role (generated from the role, its JD and SOPs from the
// Handbook, then edited by a person) and saved on the role. Pure (no
// database, no network), so scripts/check-rules.ts checks it.

export const ROLE_LEVELS = {
  intern: "Intern",
  entry: "Entry level",
  junior: "Junior (1–2 years)",
  mid: "Mid level (3–5 years)",
  senior: "Senior (5+ years)",
} as const;
export type RoleLevel = keyof typeof ROLE_LEVELS;
export const isRoleLevel = (value: unknown): value is RoleLevel => typeof value === "string" && value in ROLE_LEVELS;

/** Positions with their own part of the brief; full-time uses the main brief. */
export const TRACK_POSITIONS = ["internship", "part_time"] as const;
export type TrackPosition = (typeof TRACK_POSITIONS)[number];

/**
 * What changes for applicants to one position: what they need (empty: the
 * job's must-haves, as things an intern learns or the same for part-time)
 * and their pay budget (empty: pay isn't judged; never the full-time budget).
 */
export interface BriefTrack {
  mustHaves: string[];
  budget: string;
}

export interface RoleBrief {
  level: RoleLevel;
  /** Two or three sentences: what the job is day to day. */
  summary: string;
  mustHaves: string[];
  niceToHaves: string[];
  redFlags: string[];
  /** What strong answers and CVs show for this role. */
  goodSigns: string;
  /** Monthly budget in PKR, when there is one: the only time salary is judged. */
  budget: string;
  /** Internship and part-time applicants' own must-haves and pay. */
  tracks: Partial<Record<TrackPosition, BriefTrack>>;
}

export const BRIEF_LIMITS = { summary: 600, item: 160, items: 8, goodSigns: 800, budget: 60 } as const;

export const EMPTY_BRIEF: RoleBrief = { level: "entry", summary: "", mustHaves: [], niceToHaves: [], redFlags: [], goodSigns: "", budget: "", tracks: {} };

const text = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const list = (value: unknown) =>
  (Array.isArray(value) ? value : typeof value === "string" ? value.split("\n") : [])
    .map((item) => text(item, BRIEF_LIMITS.item).replace(/^[-•*\d.)\s]+/, ""))
    .filter(Boolean)
    .slice(0, BRIEF_LIMITS.items);

/** A brief as it may be saved: trimmed, capped, a known level. */
export function normalizeBrief(input: unknown): RoleBrief {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    level: isRoleLevel(raw.level) ? raw.level : "entry",
    summary: text(raw.summary, BRIEF_LIMITS.summary),
    mustHaves: list(raw.mustHaves),
    niceToHaves: list(raw.niceToHaves),
    redFlags: list(raw.redFlags),
    goodSigns: text(raw.goodSigns, BRIEF_LIMITS.goodSigns),
    budget: text(raw.budget, BRIEF_LIMITS.budget),
    tracks: normalizeTracks(raw.tracks ?? { internship: raw.internship, part_time: raw.partTime ?? raw.part_time }),
  };
}

function normalizeTracks(input: unknown): RoleBrief["tracks"] {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const tracks: RoleBrief["tracks"] = {};
  for (const position of TRACK_POSITIONS) {
    const entry = (raw[position] && typeof raw[position] === "object" ? raw[position] : null) as Record<string, unknown> | null;
    if (!entry) continue;
    const track = { mustHaves: list(entry.mustHaves), budget: text(entry.budget, BRIEF_LIMITS.budget) };
    if (track.mustHaves.length || track.budget) tracks[position] = track;
  }
  return tracks;
}

/**
 * The brief as one applicant is judged against it, for the position they
 * picked: their own must-haves (or the job's, as things an intern learns)
 * and their own pay budget, never another position's.
 */
export function briefFor(brief: RoleBrief, position: string | null): { brief: RoleBrief; learning: boolean; payLabel: string } {
  const track = position === "internship" || position === "part_time" ? brief.tracks[position] : undefined;
  if (position === "internship") {
    return {
      brief: { ...brief, mustHaves: track?.mustHaves.length ? track.mustHaves : brief.mustHaves, budget: track?.budget ?? "" },
      learning: !track?.mustHaves.length && brief.mustHaves.length > 0,
      payLabel: "MONTHLY STIPEND",
    };
  }
  if (position === "part_time") {
    return { brief: { ...brief, mustHaves: track?.mustHaves.length ? track.mustHaves : brief.mustHaves, budget: track?.budget ?? "" }, learning: false, payLabel: "MONTHLY BUDGET (PART-TIME)" };
  }
  return { brief, learning: false, payLabel: "MONTHLY BUDGET" };
}

export const isBriefEmpty = (brief: RoleBrief | null) => !brief || (!brief.summary && !brief.mustHaves.length && !brief.niceToHaves.length && !brief.goodSigns);

export const BRIEF_INSTRUCTIONS = `You write a hiring brief for one role at Inoma Digital, a digital agency in Okara, Pakistan. Another AI will use your brief to screen applicants fairly, so it must be specific to this role and realistic for the local market.

Use the role's title, details, job description and SOPs below. Do not invent duties that aren't implied by them.

- level: one of "intern", "entry", "junior", "mid", "senior". Most roles at a small agency hiring fresh graduates are "entry" or "junior".
- summary: two or three plain sentences on what the person does day to day.
- mustHaves: 3 to 6 things an applicant truly needs on day one. Keep them achievable for the level: for entry roles, basic skills and attitude, not years of experience.
- niceToHaves: 3 to 6 things that make an applicant stand out.
- redFlags: 2 to 5 real warning signs for this role (not "no experience" for entry roles).
- goodSigns: two or three sentences on what strong answers and CVs show for this role: the evidence to look for.
- internship: only when POSITIONS includes internship. mustHaves: 2 to 4 basics an intern needs to start (interest, a basic skill, being able to commit the time), far below the job's.
- partTime: only when POSITIONS includes part-time. mustHaves: what a part-timer needs, usually close to the job's plus their availability.
Leave budgets out: the hiring team adds those.

Reply with JSON only, no other text:
{"level": "entry", "summary": "", "mustHaves": [""], "niceToHaves": [""], "redFlags": [""], "goodSigns": "", "internship": {"mustHaves": [""]}, "partTime": {"mustHaves": [""]}}`;

export interface BriefSource {
  title: string;
  workType: "onsite" | "remote";
  positionTypes: string[];
  description: string | null;
  notes: string | null;
  docs: { kind: string; title: string; body: string }[];
}

const DOC_CHARS = 6000;
const DOCS_TOTAL = 14000;

/** What the brief is written from. */
export function briefSourceText(source: BriefSource): string {
  const lines = [
    `ROLE: ${source.title}`,
    `WHERE: ${source.workType === "remote" ? "Remote" : "On-site in Okara"}`,
    `POSITIONS: ${source.positionTypes.join(", ")}`,
  ];
  if (source.description?.trim()) lines.push(`DESCRIPTION FOR APPLICANTS: ${source.description.trim().slice(0, 2000)}`);
  if (source.notes?.trim()) lines.push(`NOTES FROM THE HIRING TEAM: ${source.notes.trim().slice(0, 2000)}`);
  let left = DOCS_TOTAL;
  for (const doc of source.docs) {
    if (left <= 0) break;
    const body = doc.body.replace(/\n{3,}/g, "\n\n").trim().slice(0, Math.min(DOC_CHARS, left));
    left -= body.length;
    lines.push("", `${doc.kind === "jd" ? "JOB DESCRIPTION" : doc.kind === "sop" ? "SOP" : "DOCUMENT"}: ${doc.title}`, body);
  }
  return lines.join("\n");
}

/** The model's brief, or null when the reply isn't one. */
export function readBrief(reply: string): RoleBrief | null {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const brief = normalizeBrief(JSON.parse(reply.slice(start, end + 1)));
    return isBriefEmpty(brief) ? null : brief;
  } catch {
    return null;
  }
}
