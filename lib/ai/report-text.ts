import type { FieldPurpose, FieldSnapshotEntry } from "@/types/template";

// Turns a period of daily reports into the plain text an AI summary reads,
// and reads the summary that comes back. Pure (no database, no network), so
// scripts/check-rules.ts checks it.
//
// What happens to the reports before the model sees them:
// - each answer carries its question and, when set, its purpose, so reports
//   written on different templates read side by side;
// - questions marked "private" are left out;
// - lines someone repeats in most of their reports (a daily routine) are
//   listed once per person instead of every day;
// - numbers are added up here, not by the model;
// - files are named, never sent.
//
// A week is summarised from its reports. A month is summarised from its
// weekly summaries (monthAsText), never from a month of raw reports: given
// that much at once, models fall back to vague, empty sentences.

export interface ReportForSummary {
  author: string;
  date: string;
  responses: Record<string, unknown> | null;
  /** The questions as they were when the report was written. */
  questions: Record<string, FieldSnapshotEntry>;
  /** Reports from before templates. */
  legacy?: { content?: string | null; blockers?: string | null; notes?: string | null };
}

export interface PeriodForSummary {
  scope: string;
  periodLabel: string;
  reports: ReportForSummary[];
  away: string[];
  tasksDone: string[];
  tasksOverdue: string[];
  /**
   * Blockers still open at the end of the last period. Leave empty for now:
   * models copy anything given from last week into this week. Whether a
   * blocker lasted is worked out at the month, from the weeks side by side.
   */
  openBlockers?: SummaryPoint[];
}

/** Longest single answer passed on; one essay must not crowd out the rest. */
export const MAX_ANSWER_CHARS = 700;
/** A line someone writes in this many of their reports is their routine. */
export const ROUTINE_MIN_REPORTS = 3;

const PURPOSE_TAG: Record<FieldPurpose, string> = {
  done: "Work done",
  plan: "Plans",
  blocker: "Blocker",
  metric: "Metric",
  note: "Note",
  private: "Private",
};

/**
 * A report's questions with today's purposes. The wording stays as it was
 * when the report was written, but a purpose set on the template later
 * still applies: it describes what the question is for, not what it said.
 */
export function withCurrentPurposes(
  snapshot: Record<string, FieldSnapshotEntry>,
  current: Record<string, FieldSnapshotEntry> | undefined,
): Record<string, FieldSnapshotEntry> {
  if (!current) return snapshot;
  const merged: Record<string, FieldSnapshotEntry> = {};
  for (const [key, entry] of Object.entries(snapshot)) {
    merged[key] = current[key]?.purpose ? { ...entry, purpose: current[key].purpose } : entry;
  }
  return merged;
}

function clip(text: string): string {
  const flat = text.replace(/\s+\n/g, "\n").trim();
  return flat.length > MAX_ANSWER_CHARS ? `${flat.slice(0, MAX_ANSWER_CHARS)}…` : flat;
}

/** A line reduced to what matters for spotting repeats: no bullets, numbering, case or punctuation. */
function lineKey(line: string): string {
  return line
    .toLowerCase()
    .replace(/^[\s•*\-\d.)\\]+/, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function answerText(entry: FieldSnapshotEntry, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  switch (entry.type) {
    case "checkbox":
      return typeof value === "boolean" ? (value ? "Yes" : "No") : null;
    case "number": {
      const number = typeof value === "number" ? value : Number(value);
      if (value === "" || !Number.isFinite(number)) return null;
      return `${number}${entry.unit ? ` ${entry.unit}` : ""}`;
    }
    case "files": {
      const names = Array.isArray(value)
        ? value.map((item) => (item && typeof item === "object" ? (item as { name?: unknown }).name : null))
        : [];
      const list = names.filter((name): name is string => typeof name === "string");
      return list.length > 0 ? `Attached ${list.length} file${list.length === 1 ? "" : "s"}: ${list.join(", ")}` : null;
    }
    default: {
      const text = Array.isArray(value) ? value.join(", ") : String(value);
      return text.trim() ? clip(text) : null;
    }
  }
}

export interface MetricTotal {
  label: string;
  unit: string | null;
  total: number;
  reports: number;
  people: number;
}

/** Number questions added up over the period, by question. */
export function metricTotals(reports: ReportForSummary[]): MetricTotal[] {
  const totals = new Map<string, MetricTotal & { names: Set<string> }>();
  for (const report of reports) {
    for (const [key, entry] of Object.entries(report.questions)) {
      if (entry.type !== "number" || entry.purpose === "private") continue;
      const raw = report.responses?.[key];
      const number = typeof raw === "number" ? raw : Number(raw);
      if (raw === "" || raw === null || raw === undefined || !Number.isFinite(number)) continue;
      const id = `${entry.label.toLowerCase()}|${entry.unit ?? ""}`;
      const current = totals.get(id) ?? { label: entry.label, unit: entry.unit, total: 0, reports: 0, people: 0, names: new Set() };
      current.total += number;
      current.reports += 1;
      current.names.add(report.author);
      current.people = current.names.size;
      totals.set(id, current);
    }
  }
  return [...totals.values()].map(({ names: _names, ...total }) => {
    void _names;
    return { ...total, total: Math.round(total.total * 100) / 100 };
  });
}

type Answer = { tag: string; label: string; text: string; multiline: boolean };

function answersOf(report: ReportForSummary): Answer[] {
  const answers: Answer[] = [];
  for (const [key, entry] of Object.entries(report.questions)) {
    if (entry.purpose === "private") continue;
    const text = answerText(entry, report.responses?.[key]);
    if (!text) continue;
    answers.push({
      tag: entry.purpose ? `[${PURPOSE_TAG[entry.purpose]}] ` : "",
      label: entry.label,
      text,
      multiline: entry.type === "textarea" || entry.type === "text",
    });
  }
  if (answers.length === 0 && report.legacy) {
    const legacy = report.legacy;
    if (legacy.content?.trim()) answers.push({ tag: "[Work done] ", label: "Work", text: clip(legacy.content), multiline: true });
    if (legacy.blockers?.trim()) answers.push({ tag: "[Blocker] ", label: "Blockers", text: clip(legacy.blockers), multiline: true });
    if (legacy.notes?.trim()) answers.push({ tag: "[Note] ", label: "Notes", text: clip(legacy.notes), multiline: true });
  }
  return answers;
}

/** Lines each person repeats in most of their reports, by person. */
export function routinesOf(reports: ReportForSummary[]): Map<string, string[]> {
  const counts = new Map<string, Map<string, { text: string; reports: number }>>();
  for (const report of reports) {
    const seen = new Set<string>();
    for (const answer of answersOf(report)) {
      if (!answer.multiline) continue;
      for (const line of answer.text.split("\n")) {
        const key = lineKey(line);
        if (key.length < 8 || seen.has(key)) continue;
        seen.add(key);
        const mine = counts.get(report.author) ?? new Map<string, { text: string; reports: number }>();
        const entry = mine.get(key) ?? { text: line.replace(/^[\s•*\-\\]+/, "").trim(), reports: 0 };
        entry.reports += 1;
        mine.set(key, entry);
        counts.set(report.author, mine);
      }
    }
  }
  const routines = new Map<string, string[]>();
  for (const [author, lines] of counts) {
    const repeated = [...lines.values()].filter((line) => line.reports >= ROUTINE_MIN_REPORTS).map((line) => line.text);
    if (repeated.length > 0) routines.set(author, repeated);
  }
  return routines;
}

export function reportsAsText(period: PeriodForSummary): string {
  const lines: string[] = [`SCOPE: ${period.scope}`, `PERIOD: ${period.periodLabel}`, ""];

  if (period.openBlockers && period.openBlockers.length > 0) {
    lines.push("BLOCKERS RAISED LAST WEEK (mention one only if this week's reports mention it again):");
    for (const blocker of period.openBlockers) lines.push(`- ${blocker.text} (${blocker.people.join(", ")})`);
    lines.push("");
  }

  const routines = routinesOf(period.reports);
  const routineKeys = new Map(
    [...routines].map(([author, list]) => [author, new Set(list.map(lineKey))] as const),
  );
  if (routines.size > 0) {
    lines.push("ROUTINE (repeated in most of their reports; not new work each day):");
    for (const [author, list] of routines) lines.push(`${author}: ${list.join("; ")}`);
    lines.push("");
  }

  const ordered = [...period.reports].sort((a, b) => a.date.localeCompare(b.date) || a.author.localeCompare(b.author));
  for (const report of ordered) {
    const skip = routineKeys.get(report.author);
    const written: string[] = [];
    for (const answer of answersOf(report)) {
      const text =
        answer.multiline && skip
          ? answer.text.split("\n").filter((line) => !skip.has(lineKey(line))).join("\n").trim()
          : answer.text;
      if (text) written.push(`${answer.tag}${answer.label}: ${text}`);
    }
    if (written.length === 0) continue;
    lines.push(`[${report.author} · ${report.date}]`, ...written, "");
  }

  const totals = metricTotals(period.reports);
  if (totals.length > 0) {
    lines.push("TOTALS (worked out exactly; quote these, do not recount):");
    for (const total of totals) {
      lines.push(
        `${total.label}: ${total.total}${total.unit ? ` ${total.unit}` : ""} over ${total.reports} reports from ${total.people} ${total.people === 1 ? "person" : "people"}`,
      );
    }
    lines.push("");
  }
  if (period.tasksDone.length > 0) lines.push(`TASKS FINISHED: ${period.tasksDone.join("; ")}`);
  if (period.tasksOverdue.length > 0) lines.push(`TASKS OVERDUE: ${period.tasksOverdue.join("; ")}`);
  lines.push(`AWAY: ${period.away.length > 0 ? period.away.join("; ") : "Nobody"}`);
  return lines.join("\n").trim();
}

// --- What comes back ----------------------------------------------------------

export interface SummaryPoint {
  text: string;
  people: string[];
}

export interface ClientWork {
  /** The client, brand or project. */
  name: string;
  work: string;
  people: string[];
}

export interface PersonWork {
  name: string;
  work: string;
}

export interface PeriodSummary {
  headline: string;
  /** Work grouped by client or project, busiest first. */
  clients: ClientWork[];
  /** One line per person. */
  people: PersonWork[];
  blockers: SummaryPoint[];
  /** What people said comes next. */
  next: SummaryPoint[];
  numbers: string[];
}

const SHAPE = `Reply with JSON only, in exactly this shape:
{"headline": "one specific sentence: the main outcome and the main risk",
 "clients": [{"name": "client or project", "work": "what was produced, with counts when given", "people": ["Full Name"]}],
 "people": [{"name": "Full Name", "work": "one line: their main work this period"}],
 "blockers": [{"text": "what is stuck and what is needed", "people": ["Full Name"]}],
 "next": [{"text": "planned next", "people": ["Full Name"]}],
 "numbers": ["only figures from TOTALS"]}`;

/** The standing instructions for a weekly summary. */
export const SUMMARY_INSTRUCTIONS = `You summarise a team's week for its managers.
Use only the reports provided. Never invent work, numbers, dates or names.
Group the work by client, brand or project; most reports name one. Busiest first, at most 10.
Be specific: name the deliverables and keep counts people wrote ("6 posts", "2 newsletters").
Only put work in a client's entry when the report names that client. Never list the same item twice.
Every point names the people it came from, exactly as written in the reports.
Each person's line names the clients they worked on; avoid "various clients".
ROUTINE lines are each person's daily routine: mention them only in that person's one line.
Describe the work; do not judge, rate or rank people.
A blocker is something stopping work that someone wrote in a report. Say who raised it and what they need.
People being away (AWAY) is never a blocker.
"next" comes only from plans written this week.
"numbers" only repeats figures from TOTALS; if there is no TOTALS section, leave it empty.
${SHAPE}`;

/** The standing instructions for a monthly summary, built from weekly ones. */
export const MONTH_INSTRUCTIONS = `You summarise a team's month for its managers, from its weekly summaries.
Use only what the weekly summaries say. Never invent work, numbers, dates or names.
Merge each client or project across the weeks into one entry. Busiest first, at most 12.
Each client's "work" is one sentence of at most 25 words describing the month, not a list of every item.
Do not add counts up across weeks.
A blocker that appears in more than one week: say for how many weeks it lasted.
Give each person one line covering the month, naming their main clients.
People being away is never a blocker. "next" comes only from the last week.
Describe the work; do not judge, rate or rank people.
${SHAPE}`;

/** A summary written out again as text: for the next period, and for the month. */
export function summaryAsText(summary: PeriodSummary): string {
  const lines = [`Headline: ${summary.headline}`];
  for (const client of summary.clients) lines.push(`Client ${client.name}: ${client.work} (${client.people.join(", ")})`);
  for (const person of summary.people) lines.push(`Person ${person.name}: ${person.work}`);
  for (const blocker of summary.blockers) lines.push(`Blocker: ${blocker.text} (${blocker.people.join(", ")})`);
  for (const next of summary.next) lines.push(`Next: ${next.text} (${next.people.join(", ")})`);
  for (const number of summary.numbers) lines.push(`Figure: ${number}`);
  return lines.join("\n");
}

/** A month's weekly summaries, as the text the monthly summary reads. */
export function monthAsText(input: {
  scope: string;
  periodLabel: string;
  weeks: { label: string; summary: PeriodSummary }[];
  away: string[];
}): string {
  const lines = [`SCOPE: ${input.scope}`, `PERIOD: ${input.periodLabel}`, ""];
  for (const week of input.weeks) lines.push(`WEEK ${week.label}`, summaryAsText(week.summary), "");
  lines.push(`AWAY: ${input.away.length > 0 ? input.away.join("; ") : "Nobody"}`);
  return lines.join("\n").trim();
}

/**
 * Reads the model's reply. Only points naming people who actually wrote a
 * report survive: a name that wasn't in the input means it was made up.
 */
export function readSummary(reply: string, authors: string[]): PeriodSummary | null {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const data = parsed as Record<string, unknown>;
  const known = new Map(authors.map((name) => [name.toLowerCase(), name]));
  const real = (value: unknown): string[] | null => {
    const names = (Array.isArray(value) ? value : []).filter((name): name is string => typeof name === "string");
    if (names.length === 0 || !names.every((name) => known.has(name.toLowerCase()))) return null;
    return names.map((name) => known.get(name.toLowerCase()) as string);
  };
  const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const list = (value: unknown) => (Array.isArray(value) ? value : []) as Record<string, unknown>[];

  const points = (value: unknown, max: number): SummaryPoint[] =>
    list(value)
      .map((item) => ({ text: str(item?.text), people: real(item?.people) }))
      .filter((point): point is SummaryPoint => Boolean(point.text && point.people))
      .slice(0, max);

  const headline = str(data.headline);
  if (!headline) return null;
  return {
    headline,
    clients: mergeClients(
      list(data.clients)
        .map((item) => ({ name: str(item?.name), work: str(item?.work), people: real(item?.people) }))
        .filter((client): client is ClientWork => Boolean(client.name && client.work && client.people)),
    ).slice(0, 12),
    people: list(data.people)
      .map((item) => ({ name: real([item?.name])?.[0] ?? "", work: str(item?.work) }))
      .filter((person) => person.name && person.work)
      .slice(0, 30),
    // Someone being on leave is not a blocker, however the model puts it.
    blockers: points(data.blockers, 6).filter((point) => !/\b(away|on leave|leave|holiday)\b/i.test(point.text)),
    next: points(data.next, 6),
    // Filler such as "no totals provided" is not a number.
    numbers: (Array.isArray(data.numbers) ? data.numbers : [])
      .filter((item): item is string => typeof item === "string" && /\d/.test(item) && !/not provided|no totals/i.test(item))
      .slice(0, 6),
  };
}

// --- Client names ----------------------------------------------------------------
//
// People write the same client many ways: "Runway", "The Runway",
// "Therunwaylooks", "ZBK" for "Zeus Boss Kids", "Voltiue" for "Voltique".
// These are merged in code, after the model replies, with plain rules that
// need no client list: the same letters once spaces, "the" and punctuation
// are gone; one name inside the other; initials; or a typo or two.

function clientKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function initials(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("");
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const kept = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = kept;
    }
  }
  return row[b.length];
}

/** True when two written names are very likely the same client. */
export function sameClient(a: string, b: string): boolean {
  const x = clientKey(a);
  const y = clientKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  // "runway" inside "therunwaylooks"; short names are too easy to find by accident.
  if (short.length >= 5 && long.includes(short)) return true;
  // "zbk" for "Zeus Boss Kids".
  const shortName = x.length <= y.length ? a : b;
  const longName = x.length <= y.length ? b : a;
  if (short.length >= 2 && short.length <= 5 && /^[a-z0-9]+$/i.test(shortName.trim()) && initials(longName) === short) return true;
  // A typo or two in a longer name: "voltiue", "beetit".
  if (short.length >= 6 && Math.abs(x.length - y.length) <= 2 && editDistance(x, y) <= (short.length >= 9 ? 2 : 1)) return true;
  return false;
}

/** Merges entries that name the same client; keeps the fullest name. */
export function mergeClients(clients: ClientWork[]): ClientWork[] {
  const merged: ClientWork[] = [];
  for (const client of clients) {
    const match = merged.find((existing) => sameClient(existing.name, client.name));
    if (!match) {
      merged.push({ ...client, people: [...client.people] });
      continue;
    }
    if (client.name.replace(/^the\s+/i, "").length > match.name.replace(/^the\s+/i, "").length) match.name = client.name;
    if (!match.work.toLowerCase().includes(client.work.toLowerCase())) match.work = `${match.work}; ${client.work}`;
    for (const person of client.people) if (!match.people.includes(person)) match.people.push(person);
  }
  return merged;
}

// --- One person's period -----------------------------------------------------------
//
// Summaries are written per person, not per department. In a department the
// same deliverable shows up in several reports (the designer, the writer and
// the manager who assigned it all list "ZBK 6 posts"), so any team total
// counts it two or three times, and no model can tell. One person's week is
// small, every line is theirs, and nothing needs merging.
//
// Blockers are not summarised at all: they are taken word for word from the
// answers to blocker questions (blockersFromReports), so nothing is lost or
// invented on the way to a manager.

export interface PersonPeriodSummary {
  /** One sentence on the period. */
  headline: string;
  /** What they worked on, by client or project. */
  work: { client: string; what: string }[];
  /** What they said comes next. */
  next: string[];
}

export const PERSON_INSTRUCTIONS = `You summarise one person's work for their manager, from their own daily reports.
Use only what the reports say. Never invent work, numbers, clients or dates.
ROLE and DEPARTMENT are context for reading the reports (what "file", "content" or "edit" means for this person); never add work because of the role.
Group the work by client, brand or project when the report names one; otherwise use "General".
Keep counts exactly as written for each item ("6 ZBK posts"); never add counts up across days.
ROUTINE lines are their daily routine: put them in one "Routine" entry, briefly.
Do not judge, rate or praise the person.
"next" comes only from plans written in the last report of the period.
Reply with JSON only, in exactly this shape:
{"headline": "one plain sentence: what this person mainly worked on",
 "work": [{"client": "client or project", "what": "what they produced or did"}],
 "next": ["planned next"]}`;

export const PERSON_MONTH_INSTRUCTIONS = `You summarise one person's month for their manager, from their own daily reports.
Use only what the reports say. Never invent work, numbers, clients or dates.
ROLE and DEPARTMENT are context for reading the reports; never add work because of the role.
One entry per client, brand or project: one sentence of at most 30 words naming the main deliverables, with counts as written.
Never add counts up across days.
ROUTINE lines are their daily routine: one short "Routine" entry.
Do not judge, rate or praise the person.
"next" comes only from the last week.
Reply with JSON only, in exactly this shape:
{"headline": "one plain sentence: what this person mainly worked on this month",
 "work": [{"client": "client or project", "what": "the month's work for that client"}],
 "next": ["planned next"]}`;

/** Parses the model's JSON, forgiving a missing closing brace at the end. */
function parseLoose(reply: string): Record<string, unknown> | null {
  const start = reply.indexOf("{");
  if (start < 0) return null;
  const end = reply.lastIndexOf("}");
  const tail = reply.slice(start).trim();
  for (const candidate of [end > start ? reply.slice(start, end + 1) : "", tail, `${tail}}`, `${tail}]}`, `${tail}"]}`]) {
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
    } catch {
      // try the next form
    }
  }
  return null;
}

/** Placeholder answers that are not plans or work. */
const EMPTY_ITEM = /^(next|no|none|nil|nothing|n\/a|na|-|no work( done)?|not applicable)\.?$/i;

export function readPersonSummary(reply: string): PersonPeriodSummary | null {
  const data = parseLoose(reply);
  if (!data) return null;
  const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const headline = str(data?.headline);
  if (!headline) return null;
  const work: { client: string; what: string }[] = [];
  for (const item of (Array.isArray(data.work) ? data.work : []) as Record<string, unknown>[]) {
    const client = str(item?.client) || "General";
    const what = str(item?.what);
    if (!what || EMPTY_ITEM.test(what)) continue;
    // The same client written two ways is one entry.
    const match = work.find((entry) => sameClient(entry.client, client));
    if (match) {
      if (client.replace(/^the\s+/i, "").length > match.client.replace(/^the\s+/i, "").length) match.client = client;
      if (!match.what.toLowerCase().includes(what.toLowerCase())) match.what = `${match.what}; ${what}`;
    } else {
      work.push({ client, what });
    }
  }
  return {
    headline,
    work: work.slice(0, 15),
    next: (Array.isArray(data.next) ? data.next : [])
      .map(str)
      .filter((item) => item && !EMPTY_ITEM.test(item) && !/^routine\b/i.test(item))
      .slice(0, 5),
  };
}

export function personSummaryAsText(summary: PersonPeriodSummary): string {
  return [
    `Headline: ${summary.headline}`,
    ...summary.work.map((entry) => `${entry.client}: ${entry.what}`),
    ...summary.next.map((item) => `Next: ${item}`),
  ].join("\n");
}

export function personMonthAsText(input: {
  person: string;
  periodLabel: string;
  weeks: { label: string; summary: PersonPeriodSummary }[];
}): string {
  const lines = [`PERSON: ${input.person}`, `PERIOD: ${input.periodLabel}`, ""];
  for (const week of input.weeks) lines.push(`WEEK ${week.label}`, personSummaryAsText(week.summary), "");
  return lines.join("\n").trim();
}

export interface ReportedBlocker {
  author: string;
  date: string;
  text: string;
}

const NOT_A_BLOCKER = /^(no|none|nil|nothing|n\/a|na|-|no blockers?|not any)\.?$/i;

/**
 * Blockers exactly as people wrote them: answers to questions marked
 * "Blocker", or, where no purpose is set, to a question with "block" in it.
 * "No" and "None" are skipped. Newest first.
 */
export function blockersFromReports(reports: ReportForSummary[]): ReportedBlocker[] {
  const found: ReportedBlocker[] = [];
  for (const report of reports) {
    for (const [key, entry] of Object.entries(report.questions)) {
      const isBlocker = entry.purpose ? entry.purpose === "blocker" : /block/i.test(entry.label);
      if (!isBlocker) continue;
      const value = report.responses?.[key];
      const text = typeof value === "string" ? clip(value) : "";
      if (!text || NOT_A_BLOCKER.test(text.trim())) continue;
      found.push({ author: report.author, date: report.date, text });
    }
    const legacy = report.legacy?.blockers?.trim();
    if (Object.keys(report.questions).length === 0 && legacy && !NOT_A_BLOCKER.test(legacy)) {
      found.push({ author: report.author, date: report.date, text: clip(legacy) });
    }
  }
  return found.sort((a, b) => b.date.localeCompare(a.date));
}

// --- Reading open answers into work items ------------------------------------------
//
// Reports stay free text. Each report is read once, on its own, into a short
// list of work items: client, kind of work, count as written, and what was
// done (made, revised, in progress, assigned, reviewed). One report is small,
// so the model reads it well. Counting and totalling over a week or a month
// then happen in code, where they are exact, instead of asking a model to add
// numbers up (which it gets wrong: "24 posts" for 19).

export type WorkAction = "made" | "revised" | "in_progress" | "assigned" | "reviewed" | "other";

export interface WorkItem {
  client: string;
  /** Singular kind of work: post, reel, video, newsletter, case study ... */
  kind: string;
  count: number | null;
  action: WorkAction;
}

export const EXTRACT_INSTRUCTIONS = `You read one person's daily report and list each piece of work in it.
Use only what the report says. Never guess a client, a kind of work or a count.
One item per piece of work. For each item give:
- client: the client, brand or project named; "General" when none is named
- kind: the kind of work, singular and short (post, reel, video, carousel, story, newsletter, case study, ad, file, calendar, website, meeting, task)
- count: the number written for it ("6 posts" is 6, "six" is 6); null when no number is written
- action: made, revised, in_progress, assigned, reviewed, or other
Team coordination (replying in groups, assigning tasks, making lists) is action "assigned" or "other", client "General".
"Changes", "changings" and "revisions" are the action "revised", never a client: the client is the name next to them.
"Working on" and "getting done" are "in_progress".
Ignore blockers and tomorrow's plans.
Reply with JSON only: {"items": [["client", "kind", count, "action"]]}

Example report: "completed 6 posts for reem and 1 videos changings and 1 LCL post changings. do changes in POM videos now all 3 videos are getting done"
Example reply: {"items": [["Reem", "post", 6, "made"], ["General", "video", 1, "revised"], ["LCL", "post", 1, "revised"], ["POM", "video", 3, "in_progress"]]}

Example report: "Completed changes in runway video and change CPA posts. Assigned tasks to everyone"
Example reply: {"items": [["Runway", "video", null, "revised"], ["CPA", "post", null, "revised"], ["General", "task", null, "assigned"]]}`;

const NOT_A_CLIENT = /^(general|changings?|changes?|revisions?|revised|misc|others?|team|various|multiple|n\/a|none)$/i;

const ACTIONS: WorkAction[] = ["made", "revised", "in_progress", "assigned", "reviewed", "other"];

const KIND_SPELLINGS: Record<string, string> = {
  carousal: "carousel",
  craousal: "carousel",
  craousel: "carousel",
  real: "reel",
  "news letter": "newsletter",
  "case studie": "case study",
  stori: "story",
};

export function normaliseKind(kind: string): string {
  let value = kind.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
  if (value.endsWith("ies")) value = `${value.slice(0, -3)}y`;
  else if (value.endsWith("s") && !value.endsWith("ss")) value = value.slice(0, -1);
  return KIND_SPELLINGS[value] ?? (value || "work");
}

export function readExtraction(reply: string): WorkItem[] | null {
  const data = parseLoose(reply);
  if (!data || !Array.isArray(data.items)) return null;
  const items: WorkItem[] = [];
  for (const raw of data.items as unknown[]) {
    const row = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object"
        ? [(raw as Record<string, unknown>).client, (raw as Record<string, unknown>).kind, (raw as Record<string, unknown>).count, (raw as Record<string, unknown>).action]
        : null;
    if (!row) continue;
    // Words that describe the work are not clients.
    const named = typeof row[0] === "string" ? row[0].trim() : "";
    const client = named && !NOT_A_CLIENT.test(named) ? named : "General";
    const kind = typeof row[1] === "string" ? normaliseKind(row[1]) : "work";
    const count = typeof row[2] === "number" && Number.isFinite(row[2]) && row[2] > 0 && row[2] < 1000 ? Math.round(row[2]) : null;
    const action = ACTIONS.includes(row[3] as WorkAction) ? (row[3] as WorkAction) : "other";
    items.push({ client, kind, count, action });
  }
  return items;
}

export interface ClientTotal {
  client: string;
  /** Counted work by action, then kind: made → { post: 19, video: 5 }. */
  counted: Partial<Record<WorkAction, Record<string, number>>>;
  /** Items with no number written. */
  uncounted: number;
}

/** Adds work items up by client (names written differently merged), in code. */
export function totalsByClient(items: WorkItem[]): ClientTotal[] {
  const totals: ClientTotal[] = [];
  for (const item of items) {
    let total = totals.find((entry) => sameClient(entry.client, item.client));
    if (!total) {
      total = { client: item.client, counted: {}, uncounted: 0 };
      totals.push(total);
    } else if (item.client.replace(/^the\s+/i, "").length > total.client.replace(/^the\s+/i, "").length) {
      total.client = item.client;
    }
    if (item.count === null) {
      total.uncounted += 1;
      continue;
    }
    const byKind = (total.counted[item.action] ??= {});
    byKind[item.kind] = (byKind[item.kind] ?? 0) + item.count;
  }
  const weight = (total: ClientTotal) =>
    Object.values(total.counted).reduce((sum, byKind) => sum + Object.values(byKind ?? {}).reduce((a, b) => a + b, 0), 0) + total.uncounted;
  return totals.sort((a, b) => (a.client === "General" ? 1 : b.client === "General" ? -1 : weight(b) - weight(a)));
}

const ACTION_WORD: Record<WorkAction, string> = {
  made: "",
  revised: "revised",
  in_progress: "in progress",
  assigned: "assigned",
  reviewed: "reviewed",
  other: "other",
};

/** "Reem: 19 posts, 5 videos · revised 1 post · 2 more without a count" */
export function clientTotalText(total: ClientTotal): string {
  const plural = (kind: string, n: number) => (n === 1 ? kind : kind.endsWith("y") ? `${kind.slice(0, -1)}ies` : `${kind}s`);
  const parts = ACTIONS.flatMap((action) => {
    const byKind = total.counted[action];
    if (!byKind) return [];
    const list = Object.entries(byKind)
      .sort((a, b) => b[1] - a[1])
      .map(([kind, n]) => `${n} ${plural(kind, n)}`)
      .join(", ");
    return [ACTION_WORD[action] ? `${ACTION_WORD[action]} ${list}` : list];
  });
  if (total.uncounted > 0) parts.push(`${total.uncounted} more without a count`);
  return `${total.client}: ${parts.join(" · ")}`;
}
