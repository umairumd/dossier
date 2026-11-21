"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { copyImportedQuestions, importApplications, prepareRoleImport } from "@/lib/actions/admin/hiring";
import {
  MAX_IMPORT_COLUMNS,
  MAX_IMPORT_ROWS,
  buildImport,
  planProblems,
  suggestMapping,
  type ColumnPlan,
  type ColumnTarget,
} from "@/lib/hiring/import";
import { QUESTION_ROLES, QUESTION_TYPES, STANDARD_FIELDS, type QuestionRole, type QuestionType, type StandardField } from "@/lib/hiring/schema";
import { readCsv, readXlsx, type SheetTable } from "@/lib/storage/sheets";
import { cn } from "@/lib/utils";

// Import old applicants: a Google Form's response sheet or a Notion
// database export. The file is read here in the browser; only the rows
// you import are sent, a chunk at a time.

// Server actions take up to 1 MB a request: chunks stay well under it.
const CHUNK_ROWS = 200;
const CHUNK_BYTES = 600_000;

function chunksOf<T>(list: T[]): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const item of list) {
    const size = new Blob([JSON.stringify(item)]).size;
    if (current.length > 0 && (current.length >= CHUNK_ROWS || bytes + size > CHUNK_BYTES)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}
const IMPORT_TYPES: QuestionType[] = ["short_text", "long_text", "single_choice", "multi_choice", "yes_no", "number", "link", "date"];
const SPECIAL: Record<string, string> = {
  ignore: "Ignore",
  submitted_at: "Applied at",
  stage: "Stage",
  rating: "Rating (out of 10)",
  note: "Notes",
};

function targetValue(target: ColumnTarget): string {
  if (target.kind === "standard") return `standard:${target.field}`;
  return target.kind;
}

export function ImportWizard({ openingId, openingTitle }: { openingId: string | null; openingTitle: string | null }) {
  // No opening: a combined sheet for several roles, split into one opening per role.
  const combined = openingId === null;
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheets, setSheets] = useState<SheetTable[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [plans, setPlans] = useState<ColumnPlan[]>([]);
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{
    added: number;
    updated: number;
    skipped: number;
    empty: number;
    versionId: string | null;
    roles?: { name: string; added: number; created: boolean; openingId: string }[];
    unassigned?: number;
    failed?: number;
    failure?: string | null;
  } | null>(null);
  const [copying, setCopying] = useState(false);
  const [matchExisting, setMatchExisting] = useState(false);

  const sheet = sheets[sheetIndex];
  const headers = sheet?.rows[0] ?? [];
  const rows = useMemo(() => (sheet ? sheet.rows.slice(1).filter((row) => row.some((cell) => cell.trim())) : []), [sheet]);
  const problems = useMemo(() => {
    if (!plans.length) return [];
    const found = planProblems(plans);
    if (combined && !plans.some((plan) => plan.target.kind === "standard" && plan.target.field === "applied_role")) {
      found.push("Choose the column that says which role each person applied for.");
    }
    return found;
  }, [plans, combined]);
  const preview = useMemo(() => (plans.length && problems.length === 0 ? buildImport(plans, rows) : null), [plans, problems, rows]);
  const tooMany = (sheet?.rows.length ?? 0) - 1 > MAX_IMPORT_ROWS;

  async function read(file: File) {
    setResult(null);
    try {
      const limits = { rows: MAX_IMPORT_ROWS + 1, cols: MAX_IMPORT_COLUMNS };
      const tables = /\.csv$/i.test(file.name)
        ? [readCsv(await file.text(), limits)]
        : readXlsx(new Uint8Array(await file.arrayBuffer()), limits);
      const usable = tables.filter((table) => table.rows.length > 1);
      if (usable.length === 0) return void toast.error("That file has no rows to import.");
      setFileName(file.name);
      // A Notion export carries stages and notes for people already imported from the form's sheet.
      setMatchExisting(/notion|\.csv$/i.test(file.name));
      setSheets(usable);
      choose(usable, 0);
    } catch {
      toast.error("That file couldn't be read. Use the .xlsx or .csv download of the sheet.");
    }
  }

  function choose(tables: SheetTable[], index: number) {
    setSheetIndex(index);
    const table = tables[index];
    setPlans(suggestMapping(table.rows[0] ?? [], table.rows.slice(1)));
  }

  function setTarget(index: number, value: string) {
    setPlans((current) =>
      current.map((plan) => {
        if (plan.index !== index) return plan;
        let target: ColumnTarget;
        if (value.startsWith("standard:")) target = { kind: "standard", field: value.slice(9) as StandardField };
        else if (value === "question") target = { kind: "question", type: "short_text", role: "detail" };
        else target = { kind: value } as ColumnTarget;
        return { ...plan, target };
      }),
    );
  }

  function patchQuestion(index: number, change: { type?: QuestionType; role?: Exclude<QuestionRole, "standard">; accepted?: string[] }) {
    setPlans((current) =>
      current.map((plan) => (plan.index === index && plan.target.kind === "question" ? { ...plan, target: { ...plan.target, ...change } } : plan)),
    );
  }

  async function runCombined() {
    if (!preview || !fileName) return;
    const byRole = new Map<string, typeof preview.applications>();
    let unassigned = 0;
    for (const application of preview.applications) {
      const name = String(application.answers.applied_role ?? "").trim();
      if (!name) {
        unassigned += 1;
        continue;
      }
      byRole.set(name, [...(byRole.get(name) ?? []), application]);
    }
    setRunning({ done: 0, total: preview.applications.length - unassigned });
    const prepared = await prepareRoleImport({
      sourceName: fileName,
      questions: preview.questions,
      roles: [...byRole].map(([name, rows]) => ({ name, positionTypes: [...new Set(rows.map((row) => row.positionType).filter(Boolean))] as string[] })),
    });
    if (!prepared.ok) {
      setRunning(null);
      return void toast.error(prepared.error);
    }
    let done = 0;
    let added = 0;
    let updated = 0;
    let skipped = 0;
    const roles: { name: string; added: number; created: boolean; openingId: string }[] = [];
    for (const [name, rows] of byRole) {
      const target = prepared.targets[name];
      if (!target) continue;
      let roleAdded = 0;
      for (const chunk of chunksOf(rows)) {
        const response = await importApplications(target.openingId, { versionId: target.versionId, sourceName: fileName, questions: null, applications: chunk, matchExisting });
        if (!response.ok) {
          setRunning(null);
          return void toast.error(`${name}: ${response.error} Running it again skips what was already imported.`);
        }
        roleAdded += response.added;
        added += response.added;
        updated += response.updated;
        skipped += response.skipped;
        done += chunk.length;
        setRunning({ done, total: preview.applications.length - unassigned });
      }
      roles.push({ name, added: roleAdded, created: target.created, openingId: target.openingId });
    }
    setRunning(null);
    setResult({ added, updated, skipped, empty: preview.skipped, versionId: null, roles, unassigned });
    router.refresh();
  }

  async function run() {
    if (combined) return runCombined();
    if (!preview || !fileName || !openingId) return;
    const list = preview.applications;
    setRunning({ done: 0, total: list.length });
    let versionId: string | null = null;
    let added = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;
    let failure: string | null = null;
    let done = 0;
    for (const chunk of chunksOf(list)) {
      const response: Awaited<ReturnType<typeof importApplications>> = await importApplications(openingId, {
        versionId,
        sourceName: fileName,
        questions: versionId ? null : preview.questions,
        applications: chunk,
        matchExisting,
      });
      if (!response.ok) {
        setRunning(null);
        toast.error(`${response.error}${added ? ` ${added} were imported before this stopped; running it again skips them.` : ""}`);
        return;
      }
      versionId = response.versionId;
      added += response.added;
      updated += response.updated;
      skipped += response.skipped;
      failed += response.failed;
      failure ??= response.failure;
      done += chunk.length;
      setRunning({ done, total: list.length });
    }
    setRunning(null);
    setResult({ added, updated, skipped, empty: preview.skipped, versionId, failed, failure });
    router.refresh();
  }

  if (result) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 py-6">
          <p className="text-base font-semibold">
            Imported {result.added} {result.added === 1 ? "applicant" : "applicants"}
            {combined ? ` into ${result.roles?.length ?? 0} roles.` : ` into ${openingTitle}.`}
          </p>
          {result.roles && (
            <ul className="flex w-full flex-col divide-y divide-line rounded-lg border border-edge text-sm">
              {result.roles.map((role) => (
                <li key={role.name} className="flex items-center justify-between gap-3 px-3 py-2">
                  <Link href={`/hiring/${role.openingId}`} className="font-medium underline-offset-4 hover:underline">
                    {role.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {role.added} added{role.created ? " · new role" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {result.unassigned ? <p className="text-sm text-warn">{result.unassigned} rows had no role and were left out.</p> : null}
          {result.failed ? (
            <p className="text-sm text-warn">
              {result.failed} {result.failed === 1 ? "row" : "rows"} couldn&apos;t be saved{result.failure ? ` (first: ${result.failure})` : ""}.
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {result.updated > 0 ? `${result.updated} existing applicants were updated with their stage, rating and notes. ` : ""}
            {result.skipped > 0 ? `${result.skipped} were already imported and skipped. ` : ""}
            {result.empty > 0 ? `${result.empty} empty rows were left out.` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={combined ? "/hiring" : `/hiring/${openingId}`}>{combined ? "See roles" : "See applicants"}</Link>
            </Button>
            {result.versionId && !matchExisting && openingId && (
              <Button
                variant="outline"
                disabled={copying}
                onClick={async () => {
                  setCopying(true);
                  const response = await copyImportedQuestions(openingId!, result.versionId!);
                  setCopying(false);
                  if (!response.ok) return void toast.error(response.error);
                  router.push(`/hiring/${openingId}/form`);
                }}
              >
                Use these questions for the form
              </Button>
            )}
          </div>
          {result.versionId && !matchExisting && openingId && (
            <p className="text-[13px] text-muted-foreground">Copies the sheet&apos;s questions into the form builder, so you only add sections and conditions. Applicants see nothing until you publish.</p>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 py-5">
          <span className="flex size-10 items-center justify-center rounded-lg bg-ok/10 text-ok" aria-hidden>
            <FileSpreadsheet className="size-5" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{fileName ?? "Choose the response sheet (.xlsx or .csv)"}</span>
            <span className="text-[13px] text-muted-foreground">
              {sheet
                ? `${rows.length} rows · ${headers.length} columns · read in your browser, nothing sent yet`
                : "From Google Sheets: File › Download › .xlsx. From Notion: ••• › Export › Markdown & CSV, then pick the CSV."}
            </span>
          </div>
          {sheets.length > 1 && (
            <Select value={String(sheetIndex)} onValueChange={(value) => choose(sheets, Number(value))}>
              <SelectTrigger className="w-44" aria-label="Sheet">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sheets.map((table, index) => (
                  <SelectItem key={index} value={String(index)}>
                    {table.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <input
            ref={input}
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void read(file);
            }}
          />
          <Button variant={sheet ? "outline" : "default"} onClick={() => input.current?.click()} disabled={running !== null}>
            <Upload data-icon="inline-start" />
            {sheet ? "Change file" : "Choose file"}
          </Button>
        </CardContent>
      </Card>

      {sheet && (
        <>
          {tooMany && <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">Only the first {MAX_IMPORT_ROWS.toLocaleString("en-US")} rows are imported at once. Split bigger sheets.</p>}
          <div className="surface-card overflow-x-auto rounded-xl bg-card">
            <table className="w-full min-w-[880px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-edge text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-normal">Sheet column</th>
                  <th className="px-3 py-2.5 font-normal">First answer</th>
                  <th className="px-3 py-2.5 font-normal">Becomes</th>
                  <th className="px-3 py-2.5 font-normal">Kind and use</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {plans.map((plan) => {
                  const ignored = plan.target.kind === "ignore";
                  const values = plan.target.kind === "question" ? distinctValues(rows, plan.index, plan.target.type) : [];
                  return (
                    <tr key={plan.index} className={cn("align-top", ignored && "text-muted-foreground")}>
                      <td className="max-w-72 px-4 py-3">
                        <span className="font-medium break-words">{plan.header}</span>
                        {ignored && plan.target.kind === "ignore" && plan.target.reason && (
                          <span className="block text-xs">{plan.target.reason === "empty" ? "Empty column" : "Same as a later column"}</span>
                        )}
                      </td>
                      <td className="max-w-56 truncate px-3 py-3 text-muted-foreground" title={plan.sample}>
                        {plan.sample || "—"}
                      </td>
                      <td className="px-3 py-3">
                        <Select value={targetValue(plan.target)} onValueChange={(value) => setTarget(plan.index, value)}>
                          <SelectTrigger className="w-56" aria-label={`What ${plan.header} becomes`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="question">A question of this role</SelectItem>
                            {(Object.keys(STANDARD_FIELDS) as StandardField[])
                              .filter((field) => field !== "cv")
                              .map((field) => (
                                <SelectItem key={field} value={`standard:${field}`}>
                                  {STANDARD_FIELDS[field].label}
                                </SelectItem>
                              ))}
                            {Object.entries(SPECIAL).map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-3">
                        {plan.target.kind === "question" ? (
                          <div className="flex flex-col gap-2">
                            <div className="flex flex-wrap gap-2">
                              <Select value={plan.target.type} onValueChange={(value) => patchQuestion(plan.index, { type: value as QuestionType, accepted: [] })}>
                                <SelectTrigger className="w-40" aria-label="Answer type">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {IMPORT_TYPES.map((type) => (
                                    <SelectItem key={type} value={type}>
                                      {QUESTION_TYPES[type]}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Select value={plan.target.role} onValueChange={(value) => patchQuestion(plan.index, { role: value as Exclude<QuestionRole, "standard"> })}>
                                <SelectTrigger className="w-36" aria-label="Use">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {(["glance", "detail"] as const)
                                    .map((role) => (
                                      <SelectItem key={role} value={role}>
                                        {QUESTION_ROLES[role]}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                            {plan.target.role === "must" && (
                              <div className="flex flex-col gap-1.5 rounded-lg bg-danger/5 p-2.5 ring-1 ring-inset ring-danger/20">
                                <span className="text-xs font-medium">Accepted answers</span>
                                {values.map((value) => (
                                  <label key={value} className="flex items-center gap-2 text-[13px]">
                                    <Checkbox
                                      checked={plan.target.kind === "question" && (plan.target.accepted ?? []).includes(value)}
                                      onCheckedChange={(checked) => {
                                        const current = plan.target.kind === "question" ? (plan.target.accepted ?? []) : [];
                                        patchQuestion(plan.index, { accepted: checked === true ? [...current, value] : current.filter((item) => item !== value) });
                                      }}
                                    />
                                    {value}
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : plan.target.kind === "standard" ? (
                          <Badge variant="success">Standard field</Badge>
                        ) : ignored ? (
                          <span className="text-xs">Not imported</span>
                        ) : (
                          <Badge variant="neutral">Applicant record</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-edge bg-card p-4 text-sm">
            <Checkbox checked={matchExisting} onCheckedChange={(checked) => setMatchExisting(checked === true)} className="mt-0.5" />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">Update applicants who are already here</span>
              <span className="text-muted-foreground">
                Matches people by email or phone and brings in their stage, rating and notes, instead of adding them twice. Use it for a Notion export after importing the form&apos;s responses.
              </span>
            </span>
          </label>

          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-edge bg-background py-3">
            <div className="text-[13px] text-muted-foreground">
              {problems.length > 0 ? (
                <span className="text-warn">{problems[0]}</span>
              ) : preview ? (
                <>
                  {preview.applications.length} applicants will be imported
                  {preview.skipped ? `, ${preview.skipped} empty rows left out` : ""}. Rows imported before are skipped, so running it again adds nothing twice.
                </>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" asChild>
                <Link href={openingId ? `/hiring/${openingId}` : "/hiring"}>Cancel</Link>
              </Button>
              <Button onClick={run} disabled={!preview || preview.applications.length === 0 || running !== null}>
                {running ? `Importing ${running.done} of ${running.total}…` : `Import ${preview?.applications.length ?? 0}`}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function distinctValues(rows: string[][], index: number, type: QuestionType): string[] {
  if (type === "yes_no") return ["Yes", "No"];
  const values = rows.map((row) => (row[index] ?? "").trim()).filter(Boolean);
  const parts = type === "multi_choice" ? values.flatMap((value) => value.split(", ").map((part) => part.trim())) : values;
  return [...new Set(parts)].slice(0, 30);
}
