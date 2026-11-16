"use client";

import { CalendarCheck, FileText, ListTodo, Megaphone } from "lucide-react";
import Image from "next/image";
import { MascotStatic } from "@/components/mascot/mascot";
import { defaultAvatar } from "@/lib/mascot";

// The left half of the signed-out screens on a wide display: what Dossier
// is, with a small crowd of buddies. Hidden on phones and tablets, where
// the form takes the whole screen.

const CROWD = [
  { seed: "teal", size: 92, lift: 0 },
  { seed: "sage", size: 104, lift: 18 },
  { seed: "coral", size: 124, lift: 0 },
  { seed: "amber", size: 104, lift: 18 },
  { seed: "violet", size: 92, lift: 0 },
];

const POINTS = [
  { icon: FileText, text: "Daily reports" },
  { icon: ListTodo, text: "Tasks" },
  { icon: CalendarCheck, text: "Attendance and leave" },
  { icon: Megaphone, text: "Announcements" },
];

export function AuthShowcase() {
  return (
    // A rounded panel set into the frame, the same shape as the page panel
    // inside the app.
    <aside className="relative hidden overflow-hidden rounded-xl border border-edge bg-card shadow-(--panel-shadow) lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      {/* A soft glow behind the buddies, and a faint grid so the panel isn't flat. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background-image:radial-gradient(60%_45%_at_50%_58%,color-mix(in_oklab,var(--foreground)_7%,transparent),transparent),linear-gradient(to_right,var(--line)_1px,transparent_1px),linear-gradient(to_bottom,var(--line)_1px,transparent_1px)] [background-size:auto,44px_44px,44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_95%)]"
      />

      <div className="relative flex items-center gap-2.5">
        <Image src="/logo.png" alt="" width={32} height={32} style={{ width: 32, height: 32 }} />
        <span className="text-lg font-semibold tracking-tight">Dossier</span>
      </div>

      <div className="relative flex flex-col items-center gap-4">
        <div className="flex flex-col items-center" aria-hidden>
          <div className="flex items-end -space-x-5">
            {CROWD.map((buddy) => (
              <span key={buddy.seed} style={{ transform: `translateY(-${buddy.lift}px)` }}>
                <MascotStatic avatar={defaultAvatar(buddy.seed)} size={buddy.size} expression="neutral" />
              </span>
            ))}
          </div>
        </div>

        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance xl:text-4xl">
            Your team&apos;s day, in one place.
          </h2>
          <p className="text-[15px] leading-relaxed text-muted-foreground text-balance">
            Reports, attendance, leave and announcements for the whole company, without the spreadsheets.
          </p>
        </div>
      </div>

      <ul className="relative grid grid-cols-[auto_auto] justify-start gap-x-10 gap-y-3">
        {POINTS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 text-sm text-foreground/80">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill-active ring-1 ring-inset ring-edge">
              <Icon className="size-4" aria-hidden />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </aside>
  );
}
