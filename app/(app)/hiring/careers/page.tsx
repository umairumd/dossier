import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { careersBase } from "@/lib/hiring/links";
import { POSITION_TYPES, WORK_TYPES } from "@/lib/hiring/schema";
import type { OpeningSummary } from "@/lib/hiring/types";
import { getHiringOverview } from "@/lib/supabase/queries/admin/hiring";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { CareersFrame } from "./careers-frame";

export const metadata = { title: "Careers site preview" };

// The careers site's front page: every role that is open and has a live
// form, grouped by where the work happens. Paused, draft and closed roles
// don't show.
export default async function CareersPreviewPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") notFound();
  const { openings } = await getHiringOverview();
  const live = openings.filter((opening) => opening.status === "open" && opening.version !== null).sort((a, b) => a.title.localeCompare(b.title));
  const hidden = openings.filter((opening) => opening.status !== "closed" && !live.includes(opening));
  const groups: [string, OpeningSummary[]][] = [
    ["At our office in Okara", live.filter((opening) => opening.workType === "onsite")],
    ["Remote", live.filter((opening) => opening.workType === "remote")],
  ];

  return (
    <div className="flex flex-col gap-4">
      <CareersFrame address={careersBase() ?? "careers.inomadigital.com"}>
        <div className="mx-auto flex max-w-2xl flex-col gap-10">
          <div className="flex flex-col gap-3 text-center">
            <h1 className="text-3xl font-semibold tracking-tight">Work with us</h1>
            <p className="text-sm text-muted-foreground">Full-time jobs and internships. Pick a role to apply; it takes about five minutes.</p>
          </div>
          {live.length === 0 && <p className="text-center text-sm text-muted-foreground">No open roles right now.</p>}
          {groups
            .filter(([, list]) => list.length > 0)
            .map(([title, list]) => (
              <section key={title} className="flex flex-col gap-3">
                <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
                <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl ring-1 ring-edge">
                  {list.map((opening) => (
                    <li key={opening.id}>
                      <Link href={`/hiring/careers/${opening.slug}`} className="group flex items-center gap-4 bg-card px-5 py-4 transition-colors hover:bg-fill-subtle">
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="font-medium">{opening.title}</span>
                          <span className="text-[13px] text-muted-foreground">
                            {WORK_TYPES[opening.workType]} · {opening.positionTypes.map((type) => POSITION_TYPES[type]).join(" or ")}
                            {opening.closesOn ? ` · apply by ${opening.closesOn}` : ""}
                          </span>
                        </span>
                        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      </CareersFrame>
      {hidden.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          Not listed: {hidden.map((opening, index) => (
            <span key={opening.id}>
              {index > 0 && ", "}
              <Link href={`/hiring/${opening.id}/form`} className="underline underline-offset-4 hover:text-foreground">
                {opening.title}
              </Link>
            </span>
          ))}
          . A role shows once its form is published and it&apos;s taking applications.
        </p>
      )}
    </div>
  );
}
