import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, ExternalLink, FileText, Mail, MessageCircle } from "lucide-react";
import { ApplicantFiles, HistoryList, NotesPad, QuickStage, RatingPicker } from "@/components/hiring/applicant-controls";
import { ApplicantAvatar } from "@/components/hiring/applicant-avatar";
import { ApplicantMenu } from "@/components/hiring/applicant-menu";
import { StageBadge } from "@/components/hiring/stage-badge";
import { StarButton } from "@/components/hiring/star-button";
import { StageSelect } from "@/components/hiring/stage-select";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { Button } from "@/components/ui/button";
import { LinkChip } from "@/components/shared/link-preview";
import { RichText } from "@/components/shared/rich-text";
import { cityName, whatsappLink } from "@/lib/hiring/format";
import { SalaryValue } from "@/components/hiring/salary-value";
import { POSITION_TYPES, activeQuestions, answerText, safeHref, type Question } from "@/lib/hiring/schema";
import { getApplication } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Applicant" };

type Group = { title: string | null; questions: Question[] };

// One applicant, read like a document: who they are and the key facts at
// the top, their answers grouped by section, and the decision (stage,
// rating, notes) in a panel that stays beside them.
export default async function ApplicantPage({ params }: { params: Promise<{ applicationId: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { applicationId } = await params;
  const app = await getApplication(applicationId);
  if (!app) notFound();

  const asked = activeQuestions(app.questions, app.answers);
  const answered = (question: Question) => answerText(app.answers[question.id]).trim() !== "";
  // An imported CV is a link (Google Drive): it sits with the contact links, not among the answers.
  const cvQuestion = app.questions.find((question) => question.type === "link" && /\b(resume|cv)\b/i.test(question.label) && safeHref(answerText(app.answers[question.id])));
  const cvLink = safeHref(answerText(app.answers.cv)) ?? (cvQuestion ? safeHref(answerText(app.answers[cvQuestion.id])) : null);

  // Answers under their section headings. An imported sheet only has answers
  // for the path the applicant took, so its empty questions are left out.
  const groups: Group[] = [{ title: null, questions: [] }];
  for (const question of asked) {
    if (question.role === "standard" || question.type === "file" || question.id === cvQuestion?.id) continue;
    if (question.type === "section") {
      groups.push({ title: question.label, questions: [] });
      continue;
    }
    if (app.fromImport && !answered(question)) continue;
    groups[groups.length - 1].questions.push(question);
  }
  const shownGroups = groups.filter((group) => group.questions.length > 0);
  const known = new Set(app.questions.map((question) => question.id));
  const loose = Object.keys(app.answers).filter((key) => !known.has(key) && answerText(app.answers[key]).trim());
  if (loose.length) shownGroups.push({ title: "Other answers", questions: loose.map((key) => ({ id: key, label: key, type: "short_text", required: false, role: "detail" })) });

  const city = cityName(app.city);
  const whatsapp = whatsappLink(app.phone);
  const salaryRaw = answerText(app.answers.expected_salary) || null;
  const hasSalary = app.expectedSalary !== null || app.expectedSalaryMax !== null || !!salaryRaw?.trim();
  const subtitle = [app.appliedRole && app.appliedRole !== app.openingTitle ? app.appliedRole : app.openingTitle, app.positionType ? POSITION_TYPES[app.positionType] : null, city]
    .filter(Boolean)
    .join(" · ");
  const facts = (
    [
      ["Expected salary", hasSalary ? <SalaryValue key="salary" min={app.expectedSalary} max={app.expectedSalaryMax} raw={salaryRaw} prefix /> : null],
      ["Can start", app.startWhen],
      ["Source", app.channel],
      ["Applied", format(new Date(app.submittedAt), "d MMM yyyy")],
    ] as [string, React.ReactNode][]
  ).filter(([, value]) => value);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <BreadcrumbLabel label={app.fullName} />
      <article className="flex min-w-0 flex-col gap-8">
        <div className="flex items-center justify-between gap-2 text-sm">
          <Link href={`/hiring/${app.openingId}`} className="text-muted-foreground transition-colors hover:text-foreground">
            ← {app.openingTitle}
          </Link>
          <div className="flex items-center gap-1">
            <NeighbourLink id={app.previousId} label="Newer" direction="previous" />
            <NeighbourLink id={app.nextId} label="Older" direction="next" />
            <ApplicantMenu applicationId={app.id} openingId={app.openingId} archived={app.archived} />
          </div>
        </div>

        {app.archived && (
          <p className="rounded-lg bg-fill-subtle px-3 py-2 text-[13px] text-muted-foreground">Archived. They don&apos;t show in the stage tabs until you bring them back.</p>
        )}
        <header className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <ApplicantAvatar name={app.fullName} size={56} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex items-center gap-1">
                <h1 className="text-2xl font-semibold tracking-tight break-words">{app.fullName}</h1>
                <StarButton applicationId={app.id} starred={app.starred} size="md" />
              </div>
              <p className="text-sm text-muted-foreground">{subtitle}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {app.email && (
              <a href={`mailto:${app.email}`} className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <Mail className="size-4" aria-hidden />
                {app.email}
              </a>
            )}
            {app.phone && (
              <a href={whatsapp ?? `tel:${app.phone}`} target={whatsapp ? "_blank" : undefined} rel="noopener noreferrer" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <MessageCircle className="size-4" aria-hidden />
                {app.phone}
                {whatsapp && <span className="sr-only">(opens WhatsApp)</span>}
              </a>
            )}
            {cvLink && (
              <a href={cvLink} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline">
                <FileText className="size-4" aria-hidden />
                {/* Imported CVs live on Google Drive. */}
                {app.fromImport ? "Open CV in Drive" : "Open CV"}
                <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
              </a>
            )}
          </div>
          {facts.length > 0 && (
            // As many columns as there are facts, so a short list doesn't leave empty cells.
            <dl className="grid gap-px overflow-hidden rounded-xl bg-edge ring-1 ring-edge max-sm:!grid-cols-2" style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>
              {facts.map(([label, value]) => (
                <div key={label} className="flex min-w-0 flex-col gap-1 bg-card px-4 py-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="flex min-w-0 truncate text-sm font-medium" title={typeof value === "string" ? value : undefined}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </header>

        {shownGroups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No other answers.</p>
        ) : (
          shownGroups.map((group, index) => (
            <section key={`${group.title}-${index}`} className="flex flex-col gap-5">
              {group.title && (
                <h2 className="flex items-center gap-3 text-sm font-semibold">
                  {group.title}
                  <span className="h-px flex-1 bg-line" aria-hidden />
                </h2>
              )}
              <dl className="flex flex-col gap-5">
                {group.questions.map((question) => (
                  <Answer key={question.id} question={question} value={app.answers[question.id]} />
                ))}
              </dl>
            </section>
          ))
        )}
      </article>

      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] [&>*]:shrink-0">
        <div className="surface-card flex flex-col gap-4 rounded-xl bg-card p-4">
          <QuickStage applicationId={app.id} stage={app.stage} />
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Stage</span>
            <StageSelect key={app.stage} applicationId={app.id} stage={app.stage} size="default" className="w-full" />
          </div>
          <RatingPicker applicationId={app.id} rating={app.rating} />
        </div>

        {app.ai && (
          // Filled in by the AI review once it's switched on; the columns are ready for it.
          <div className="surface-card flex flex-col gap-2 rounded-xl bg-card p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">AI review</h2>
              <span className="text-sm font-semibold tabular-nums">{app.ai.score}/100</span>
            </div>
            {app.ai.recommendation && <p className="text-[13px]">{app.ai.recommendation}</p>}
            {app.ai.strengths && <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Strengths: </span>{app.ai.strengths}</p>}
            {app.ai.concerns && <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Concerns: </span>{app.ai.concerns}</p>}
          </div>
        )}

        <ApplicantFiles applicationId={app.id} files={app.files} />

        <div className="surface-card flex flex-col gap-3 rounded-xl bg-card p-4">
          <h2 className="text-sm font-semibold">Notes &amp; history</h2>
          <NotesPad applicationId={app.id} notes={app.notes} />
          <HistoryList activity={app.activity} />
        </div>

        {app.others.length > 0 && (
          <div className="surface-card flex flex-col gap-2 rounded-xl bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Also applied</h2>
              <Link
                href={`/hiring/applicants/compare?ids=${[app.id, ...app.others.map((other) => other.id)].slice(0, 4).join(",")}`}
                className="text-[13px] font-medium underline-offset-4 hover:underline"
              >
                Compare
              </Link>
            </div>
            {app.others.map((other) => (
              <Link
                key={other.id}
                href={`/hiring/applicants/${other.id}`}
                className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-fill-subtle"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{other.openingTitle}</span>
                  <span className="text-xs text-muted-foreground">{format(new Date(other.submittedAt), "d MMM yyyy")}</span>
                </span>
                <StageBadge stage={other.stage} />
              </Link>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

function NeighbourLink({ id, label, direction }: { id: string | null; label: string; direction: "previous" | "next" }) {
  const icon = direction === "previous" ? <ChevronLeft data-icon="inline-start" /> : <ChevronRight data-icon="inline-end" />;
  if (!id) {
    return (
      <Button variant="ghost" size="sm" disabled>
        {direction === "previous" && icon}
        {label}
        {direction === "next" && icon}
      </Button>
    );
  }
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link href={`/hiring/applicants/${id}`}>
        {direction === "previous" && icon}
        {label}
        {direction === "next" && icon}
      </Link>
    </Button>
  );
}

/**
 * One answer under its question, links clickable the way reports show them:
 * an answer that is only links (a portfolio, "drive link, drive link")
 * becomes link cards; links inside a sentence become chips. Lists show as
 * chips, long text keeps its line breaks.
 */
function Answer({ question, value }: { question: Question; value: unknown }) {
  const text = answerText(value).trim();
  const list = Array.isArray(value) ? value.map(String) : question.type === "multi_choice" ? text.split(", ").filter(Boolean) : null;
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  const onlyLinks = tokens.length > 0 && tokens.length <= 12 && tokens.every((token) => safeHref(token) && /[./]/.test(token));
  const hasLink = /https?:\/\/|www\./i.test(text);
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="text-[13px] text-muted-foreground">{question.label}</dt>
      <dd className="text-[15px] leading-relaxed">
        {!text ? (
          <span className="text-muted-foreground">No answer</span>
        ) : list && list.length > 1 ? (
          <span className="flex flex-wrap gap-1.5">
            {list.map((item) => (
              <span key={item} className="rounded-md bg-fill-active px-2 py-0.5 text-[13px]">
                {item}
              </span>
            ))}
          </span>
        ) : onlyLinks ? (
          // Small chips with the site's icon; several links are numbered so they can be told apart.
          <span className="-mx-0.5 flex flex-wrap gap-y-1.5">
            {tokens.map((token, index) => (
              <LinkChip key={`${token}-${index}`} href={safeHref(token)!}>
                {tokens.length > 1 ? `Link ${index + 1}` : undefined}
              </LinkChip>
            ))}
          </span>
        ) : hasLink ? (
          <RichText text={text} className="text-[15px]" />
        ) : (
          <span className="break-words whitespace-pre-wrap">{text}</span>
        )}
      </dd>
    </div>
  );
}
