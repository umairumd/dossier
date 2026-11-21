import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { ApplicantAvatar } from "@/components/hiring/applicant-avatar";
import { StageBadge } from "@/components/hiring/stage-badge";
import { LinkChip } from "@/components/shared/link-preview";
import { RichText } from "@/components/shared/rich-text";
import { cityName, salaryDisplay } from "@/lib/hiring/format";
import { POSITION_TYPES, activeQuestions, answerText, safeHref } from "@/lib/hiring/schema";
import type { ApplicationDetail } from "@/lib/hiring/types";
import { getApplication } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { cn } from "@/lib/utils";

export const metadata = { title: "Compare applications" };

type Row = { label: string; values: (string | null)[]; stage?: boolean };

const labelKey = (text: string) => text.toLowerCase().replace(/\(optional\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// The same person's applications side by side, so what changed between
// them (salary, availability, answers) is easy to see.
export default async function CompareApplicationsPage({ searchParams }: { searchParams: Promise<{ ids?: string; diff?: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { ids = "", diff } = await searchParams;
  const list = [...new Set(ids.split(","))].slice(0, 4);
  const apps = (await Promise.all(list.map((id) => getApplication(id)))).filter((app): app is ApplicationDetail => app !== null);
  if (apps.length === 0) notFound();
  apps.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const onlyDifferences = diff === "1";

  const salary = (app: ApplicationDetail) => salaryDisplay(app.expectedSalary, app.expectedSalaryMax, answerText(app.answers.expected_salary) || null)?.text ?? null;
  const facts: Row[] = [
    { label: "Role", values: apps.map((app) => app.appliedRole ?? app.openingTitle) },
    { label: "Position", values: apps.map((app) => (app.positionType ? POSITION_TYPES[app.positionType] : null)) },
    { label: "Applied", values: apps.map((app) => format(new Date(app.submittedAt), "d MMM yyyy")) },
    { label: "Stage", values: apps.map((app) => app.stage), stage: true },
    { label: "Rating", values: apps.map((app) => (app.rating === null ? null : `${app.rating}/10`)) },
    { label: "Expected salary", values: apps.map(salary) },
    { label: "Can start", values: apps.map((app) => app.startWhen) },
    { label: "City", values: apps.map((app) => cityName(app.city)) },
    { label: "Source", values: apps.map((app) => app.channel) },
    { label: "Email", values: apps.map((app) => app.email) },
    { label: "WhatsApp", values: apps.map((app) => app.phone) },
  ];

  // Answers lined up by question wording, in the order they were first asked.
  const answers = new Map<string, Row>();
  apps.forEach((app, column) => {
    for (const question of activeQuestions(app.questions, app.answers)) {
      if (question.role === "standard" || question.type === "section" || question.type === "file") continue;
      const value = answerText(app.answers[question.id]).trim();
      if (!value) continue;
      const key = labelKey(question.label);
      if (!answers.has(key)) answers.set(key, { label: question.label, values: apps.map(() => null) });
      answers.get(key)!.values[column] = value;
    }
  });

  // "0300 1234567" and "03001234567" are the same answer.
  const differs = (row: Row) => new Set(row.values.map((value) => (value ?? "").replace(/\s+/g, "").toLowerCase())).size > 1;
  const keep = (row: Row) => !onlyDifferences || differs(row);
  const query = (next: boolean) => `/hiring/applicants/compare?ids=${apps.map((app) => app.id).join(",")}${next ? "&diff=1" : ""}`;

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/hiring/applicants/${apps[0].id}`} className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← {apps[0].fullName}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <ApplicantAvatar name={apps[0].fullName} size={44} />
          <div className="flex flex-col">
            <h1 className="text-2xl font-semibold tracking-tight">{apps[0].fullName}</h1>
            <p className="text-sm text-muted-foreground">{apps.length} applications, newest first. Rows that differ are marked.</p>
          </div>
        </div>
        <div className="flex rounded-lg bg-fill-hover p-0.5 text-[13px] ring-1 ring-inset ring-edge">
          <Link href={query(false)} className={cn("rounded-md px-3 py-1.5", !onlyDifferences ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>
            Everything
          </Link>
          <Link href={query(true)} className={cn("rounded-md px-3 py-1.5", onlyDifferences ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>
            Only differences
          </Link>
        </div>
      </div>

      <div className="surface-card overflow-x-auto rounded-xl bg-card">
        <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth: 200 + apps.length * 220 }}>
          <colgroup>
            <col style={{ width: "24%" }} />
            {apps.map((app) => (
              <col key={app.id} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-edge text-left">
              <th className="px-4 py-3 text-xs font-normal text-muted-foreground" />
              {apps.map((app) => (
                <th key={app.id} className="px-4 py-3 align-bottom font-normal">
                  <Link href={`/hiring/applicants/${app.id}`} className="flex flex-col gap-0.5 hover:underline">
                    <span className="truncate font-medium">{app.openingTitle}</span>
                    <span className="text-xs text-muted-foreground">{format(new Date(app.submittedAt), "d MMM yyyy")}</span>
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {[...facts.filter(keep), ...(answers.size ? [null] : []), ...[...answers.values()].filter(keep)].map((row, index) =>
              row === null ? (
                <tr key={`answers-${index}`} className="bg-fill-subtle">
                  <td colSpan={apps.length + 1} className="px-4 py-2 text-xs font-medium text-muted-foreground">
                    Answers
                  </td>
                </tr>
              ) : (
                <tr key={`${row.label}-${index}`} className="align-top">
                  <td className="px-4 py-3 text-[13px] text-muted-foreground">
                    <span className="flex items-start gap-2">
                      {differs(row) && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn" title="Differs" aria-label="Differs" />}
                      <span className="min-w-0 break-words">{row.label}</span>
                    </span>
                  </td>
                  {row.values.map((value, column) => (
                    <td key={column} className="px-4 py-3 break-words whitespace-pre-wrap">
                      {value === null ? (
                        <span className="text-muted-foreground/50">—</span>
                      ) : row.stage ? (
                        <StageBadge stage={value} />
                      ) : value.split(/[\s,]+/).filter(Boolean).every((token) => safeHref(token) && /[./]/.test(token)) ? (
                        <span className="flex flex-wrap gap-1">
                          {value
                            .split(/[\s,]+/)
                            .filter(Boolean)
                            .map((token, at) => (
                              <LinkChip key={`${token}-${at}`} href={safeHref(token)!} />
                            ))}
                        </span>
                      ) : /https?:\/\/|www\./i.test(value) ? (
                        <RichText text={value} className="text-sm" />
                      ) : (
                        value
                      )}
                    </td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
