import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { Briefcase, CalendarClock, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, FileText, Mail, MapPin, Megaphone, MessageCircle, Tag, Wallet } from "lucide-react";
import { ApplicantFiles, HistoryList, NotesPad, QuickStage, RatingPicker } from "@/components/hiring/applicant-controls";
import { ApplicantAvatar } from "@/components/hiring/applicant-avatar";
import { ApplicantMenu } from "@/components/hiring/applicant-menu";
import { AnswerGroups } from "@/components/hiring/applicant-answers";
import { AiReviewPanel } from "@/components/hiring/ai-review";
import { CvTextButton } from "@/components/hiring/cv-text";
import { isCvReaderConfigured } from "@/lib/hiring/cv-reader";
import { StageBadge } from "@/components/hiring/stage-badge";
import { StarButton } from "@/components/hiring/star-button";
import { StageSelect } from "@/components/hiring/stage-select";
import { BreadcrumbLabel } from "@/components/layout/breadcrumb-label";
import { Button } from "@/components/ui/button";
import { cityName, whatsappLink } from "@/lib/hiring/format";
import { SalaryValue } from "@/components/hiring/salary-value";
import { POSITION_TYPES, answerText } from "@/lib/hiring/schema";
import { answerGroups } from "@/lib/hiring/answer-groups";
import { getApplication } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";

export const metadata = { title: "Applicant" };

// One applicant, read like a document: who they are and the key facts at
// the top, their answers grouped by section, and the decision (stage,
// rating, notes) in a panel that stays beside them.
export default async function ApplicantPage({ params }: { params: Promise<{ applicationId: string }> }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { applicationId } = await params;
  const app = await getApplication(applicationId);
  if (!app) notFound();

  const { groups: shownGroups, cvLink } = answerGroups(app);

  const city = cityName(app.city);
  const whatsapp = whatsappLink(app.phone);
  const salaryRaw = answerText(app.answers.expected_salary) || null;
  const hasSalary = app.expectedSalary !== null || app.expectedSalaryMax !== null || !!salaryRaw?.trim();
  const designation = app.appliedRole && app.appliedRole !== app.openingTitle ? app.appliedRole : app.openingTitle;
  const pill = "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] whitespace-nowrap";
  // Each position its own quiet colour, so it reads at a glance.
  const positionTone = { full_time: "bg-violet-500/15 text-violet-300", internship: "bg-sky-500/15 text-sky-300", part_time: "bg-amber-500/15 text-amber-300" } as const;
  const facts = (
    [
      [Wallet, "Expected salary", hasSalary ? <SalaryValue key="salary" min={app.expectedSalary} max={app.expectedSalaryMax} raw={salaryRaw} prefix /> : null],
      [CalendarClock, "Can start", app.startWhen],
      [Megaphone, "Source", app.channel],
      [Tag, "Campaign", app.campaign],
      [CalendarDays, "Applied", format(new Date(app.submittedAt), "d MMM yyyy")],
    ] as [typeof Wallet, string, React.ReactNode][]
  ).filter(([, , value]) => value);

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
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex items-center gap-1">
                <h1 className="text-2xl font-semibold tracking-tight break-words">{app.fullName}</h1>
                <StarButton applicationId={app.id} starred={app.starred} size="md" />
              </div>
              {/* Designation, position and city as one row of pills. */}
              <div className="flex flex-wrap gap-1.5">
                <span className={`${pill} max-w-full bg-fill-subtle text-muted-foreground`}>
                  <Briefcase className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{designation}</span>
                </span>
                {app.positionType && <span className={`${pill} ${positionTone[app.positionType]}`}>{POSITION_TYPES[app.positionType]}</span>}
                {city && (
                  <span className={`${pill} bg-fill-subtle text-muted-foreground`}>
                    <MapPin className="size-3.5 shrink-0" aria-hidden />
                    {city}
                  </span>
                )}
              </div>
            </div>
          </div>
          {/* Reach them, then their CV: one row of links. */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            {app.email && (
              <a href={`mailto:${app.email}`} className="flex min-w-0 items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <Mail className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{app.email}</span>
              </a>
            )}
            {app.phone && (
              <a href={whatsapp ?? `tel:${app.phone}`} target={whatsapp ? "_blank" : undefined} rel="noopener noreferrer" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <MessageCircle className="size-4 shrink-0" aria-hidden />
                {app.phone}
                {whatsapp && <span className="sr-only">(opens WhatsApp)</span>}
              </a>
            )}
            <CvTextButton applicationId={app.id} cv={app.cv} readerReady={isCvReaderConfigured()} />
            {cvLink && (
              <a href={cvLink} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline">
                <FileText className="size-4 shrink-0" aria-hidden />
                {/* Imported CVs live on Google Drive. */}
                {app.fromImport ? "Open CV in Drive" : "Open CV"}
                <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
              </a>
            )}
          </div>
          {facts.length > 0 && (
            // As many columns as there are facts, so a short list doesn't leave empty cells.
            <dl className="grid gap-px overflow-hidden rounded-xl bg-edge ring-1 ring-edge max-sm:!grid-cols-2" style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>
              {facts.map(([Icon, label, value]) => (
                <div key={label} className="flex min-w-0 flex-col gap-1 bg-card px-4 py-3">
                  <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    {label}
                  </dt>
                  <dd className="flex min-w-0 truncate text-sm font-medium" title={typeof value === "string" ? value : undefined}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </header>

        <AiReviewPanel key={app.ai?.reviewedAt ?? "none"} applicationId={app.id} openingId={app.openingId} ai={app.ai} briefUpdatedAt={app.briefUpdatedAt} cvRead={app.cv.status === "ok"} />

        <AnswerGroups groups={shownGroups} answers={app.answers} />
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
