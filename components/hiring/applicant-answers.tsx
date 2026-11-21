import { LinkChip } from "@/components/shared/link-preview";
import { RichText } from "@/components/shared/rich-text";
import type { AnswerGroup } from "@/lib/hiring/answer-groups";
import { answerText, safeHref, type Question } from "@/lib/hiring/schema";
import { cn } from "@/lib/utils";

/** The answers under their section headings: the applicant page and the quick view. */
export function AnswerGroups({ groups, answers, compact = false }: { groups: AnswerGroup[]; answers: Record<string, unknown>; compact?: boolean }) {
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">No other answers.</p>;
  return (
    <>
      {groups.map((group, index) => (
        <section key={`${group.title}-${index}`} className={cn("flex flex-col", compact ? "gap-4" : "gap-5")}>
          {group.title && (
            <h2 className="flex items-center gap-3 text-sm font-semibold">
              {group.title}
              <span className="h-px flex-1 bg-line" aria-hidden />
            </h2>
          )}
          <dl className={cn("flex flex-col", compact ? "gap-4" : "gap-5")}>
            {group.questions.map((question) => (
              <Answer key={question.id} question={question} value={answers[question.id]} compact={compact} />
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}

/**
 * One answer under its question, links clickable the way reports show them:
 * an answer that is only links (a portfolio, "drive link, drive link")
 * becomes link cards; links inside a sentence become chips. Lists show as
 * chips, long text keeps its line breaks.
 */
export function Answer({ question, value, compact = false }: { question: Question; value: unknown; compact?: boolean }) {
  const text = answerText(value).trim();
  const list = Array.isArray(value) ? value.map(String) : question.type === "multi_choice" ? text.split(", ").filter(Boolean) : null;
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  const onlyLinks = tokens.length > 0 && tokens.length <= 12 && tokens.every((token) => safeHref(token) && /[./]/.test(token));
  const hasLink = /https?:\/\/|www\./i.test(text);
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="text-[13px] text-muted-foreground">{question.label}</dt>
      <dd className={cn("leading-relaxed", compact ? "text-sm" : "text-[15px]")}>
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
          <RichText text={text} className={compact ? "text-sm" : "text-[15px]"} />
        ) : (
          <span className="break-words whitespace-pre-wrap">{text}</span>
        )}
      </dd>
    </div>
  );
}
