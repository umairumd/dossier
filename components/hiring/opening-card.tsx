import Link from "next/link";
import { RoleSwitch } from "@/components/hiring/role-switch";
import { POSITION_TYPES } from "@/lib/hiring/schema";
import type { OpeningSummary } from "@/lib/hiring/types";

/** Applicants being worked on: past "applied" and "reviewed", not yet decided. */
export function inProgressCount(opening: OpeningSummary): number {
  return opening.counts.shortlisted + opening.counts.second_priority + opening.counts.interviewed;
}

function stateLine(opening: OpeningSummary): { text: string; warn: boolean } {
  if (opening.status === "closed") return { text: "Closed", warn: false };
  if (opening.version === null) return opening.total > 0 ? { text: "Form not live", warn: true } : { text: "Draft", warn: false };
  return opening.status === "open" ? { text: "Taking applications", warn: false } : { text: "Paused", warn: false };
}

/** Roles as rows: what each takes, how many applied, how many are new or in progress, and an on/off switch. */
export function OpeningList({ title, openings }: { title: string; openings: OpeningSummary[] }) {
  if (openings.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="label-eyebrow px-1">
        {title} · {openings.length}
      </h2>
      <div className="surface-card overflow-hidden rounded-xl bg-card">
        <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_5rem_5rem_6rem_7rem] items-center gap-4 border-b border-edge px-4 py-2 text-xs text-muted-foreground md:grid">
          <span>Role</span>
          <span className="text-right">Applicants</span>
          <span className="text-right">New</span>
          <span className="text-right">In progress</span>
          <span className="text-right">Taking applications</span>
        </div>
        <ul className="divide-y divide-line">
          {openings.map((opening) => {
            const state = stateLine(opening);
            const types = (Object.keys(POSITION_TYPES) as (keyof typeof POSITION_TYPES)[]).filter((type) => opening.positionTypes.includes(type)).map((type) => POSITION_TYPES[type]);
            return (
              <li key={opening.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 transition-colors hover:bg-fill-subtle md:grid-cols-[minmax(0,1fr)_5rem_5rem_6rem_7rem]">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <Link href={`/hiring/${opening.id}`} className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
                    {opening.title}
                  </Link>
                  <span className="truncate text-[13px] text-muted-foreground">
                    {types.join(" · ")} · <span className={state.warn ? "text-warn" : undefined}>{state.text}</span>
                  </span>
                </span>
                <span className="hidden text-right tabular-nums md:block">{opening.total}</span>
                <span className="hidden text-right tabular-nums md:block">{opening.newThisWeek || <span className="text-muted-foreground/50">—</span>}</span>
                <span className="hidden text-right tabular-nums md:block">{inProgressCount(opening) || <span className="text-muted-foreground/50">—</span>}</span>
                <span className="flex justify-end">
                  <RoleSwitch openingId={opening.id} open={opening.status === "open"} published={opening.version !== null} title={opening.title} />
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
