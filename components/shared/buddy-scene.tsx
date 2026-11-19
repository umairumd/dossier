"use client";

import { useMemo } from "react";
import { useSignedInBuddy } from "@/components/layout/signed-in-buddy";
import { MascotStatic } from "@/components/mascot/mascot";
import { defaultAvatar, sanitizeAvatar, type Expression } from "@/lib/mascot";
import { cn } from "@/lib/utils";

// Small scenes for empty states and welcome screens: the person's own buddy
// next to a simple prop (a blank page, a finished checklist, a megaphone, an
// open door). The buddy is the one they customised, so the picture is theirs;
// the props are drawn with the theme's own colours, so the scene looks right
// in dark and light without separate artwork.

export type BuddySceneName =
  | "no-reports"
  | "no-tasks"
  | "no-announcements"
  | "no-team"
  | "no-invitations"
  | "no-departments"
  | "no-results"
  | "all-done"
  | "welcome"
  | "team";

const INK = "var(--foreground)";
const PAPER = "var(--card)";
const EDGE = "var(--line-strong)";
const SOFT = "var(--fill-active)";
const MUTED = "var(--muted-foreground)";
const OK = "var(--status-ok)";

/** A blank page with three faint lines and a pencil beside it. */
function PageAndPencil() {
  return (
    <svg viewBox="0 0 92 84" width={92} height={84} aria-hidden>
      <g transform="rotate(8 40 44)">
        <rect
          x="14"
          y="14"
          width="48"
          height="60"
          rx="6"
          fill={PAPER}
          stroke={EDGE}
          strokeWidth="1.5"
        />
        <rect x="23" y="28" width="30" height="4" rx="2" fill={SOFT} />
        <rect x="23" y="39" width="30" height="4" rx="2" fill={SOFT} />
        <rect x="23" y="50" width="20" height="4" rx="2" fill={SOFT} />
      </g>
      <g transform="rotate(-38 74 62)">
        <rect
          x="62"
          y="58"
          width="24"
          height="7"
          rx="2"
          fill={INK}
          opacity="0.8"
        />
        <path
          d="M62 58 L55 61.5 L62 65 Z"
          fill={PAPER}
          stroke={EDGE}
          strokeWidth="1"
        />
        <rect x="83" y="58" width="5" height="7" rx="2" fill={MUTED} />
      </g>
    </svg>
  );
}

/** A card with every box ticked. */
function Checklist() {
  return (
    <svg viewBox="0 0 92 84" width={92} height={84} aria-hidden>
      <rect
        x="10"
        y="10"
        width="72"
        height="64"
        rx="9"
        fill={PAPER}
        stroke={EDGE}
        strokeWidth="1.5"
      />
      {[24, 42, 60].map((y, index) => (
        <g key={y}>
          <rect x="20" y={y - 6} width="12" height="12" rx="3.5" fill={SOFT} />
          <path
            d={`M23 ${y} l2.6 2.8 l4.6 -5.4`}
            fill="none"
            stroke={OK}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect
            x="39"
            y={y - 2}
            width={[34, 26, 31][index]}
            height="4"
            rx="2"
            fill={MUTED}
            opacity="0.55"
          />
        </g>
      ))}
    </svg>
  );
}

/** A megaphone resting on the ground, with a few specks of dust. */
function Megaphone() {
  return (
    <svg viewBox="0 0 92 84" width={92} height={84} aria-hidden>
      <g transform="rotate(-14 46 52)">
        <path
          d="M22 44 L58 28 L58 70 L22 56 Z"
          fill={INK}
          opacity="0.88"
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <rect x="12" y="42" width="12" height="16" rx="4" fill={MUTED} />
        <ellipse
          cx="59"
          cy="49"
          rx="6"
          ry="21.5"
          fill={PAPER}
          stroke={INK}
          strokeWidth="2"
        />
        <rect x="26" y="57" width="7" height="14" rx="3" fill={MUTED} />
      </g>
      <circle cx="76" cy="20" r="1.8" fill={MUTED} />
      <circle cx="84" cy="34" r="1.2" fill={MUTED} />
      <circle cx="68" cy="10" r="1.2" fill={MUTED} />
    </svg>
  );
}

/** An open door with light behind it. */
function Door() {
  return (
    <svg viewBox="0 0 92 96" width={92} height={96} aria-hidden>
      <rect
        x="14"
        y="8"
        width="44"
        height="80"
        rx="8"
        fill="var(--status-warn)"
        opacity="0.18"
      />
      <rect
        x="14"
        y="8"
        width="44"
        height="80"
        rx="8"
        fill="none"
        stroke={EDGE}
        strokeWidth="1.5"
      />
      <path
        d="M58 10 L82 2 Q86 1 86 5 L86 91 Q86 95 82 94 L58 86 Z"
        fill={PAPER}
        stroke={EDGE}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="64" cy="50" r="2.2" fill={MUTED} />
    </svg>
  );
}

/** Two empty seats waiting for teammates: dashed outlines where buddies will be. */
function EmptySeats() {
  return (
    <svg viewBox="0 0 104 84" width={104} height={84} aria-hidden>
      <rect
        x="8"
        y="30"
        width="40"
        height="40"
        rx="15"
        fill="none"
        stroke={MUTED}
        strokeWidth="1.8"
        strokeDasharray="5 5"
        opacity="0.7"
      />
      <rect
        x="56"
        y="22"
        width="40"
        height="40"
        rx="15"
        fill="none"
        stroke={MUTED}
        strokeWidth="1.8"
        strokeDasharray="5 5"
        opacity="0.45"
      />
      <path
        d="M28 44 v12 M22 50 h12"
        stroke={MUTED}
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.8"
      />
    </svg>
  );
}

/** An envelope with its flap open and a card half out. */
function Envelope() {
  return (
    <svg viewBox="0 0 96 84" width={96} height={84} aria-hidden>
      <g transform="rotate(-6 48 50)">
        <rect
          x="24"
          y="14"
          width="48"
          height="40"
          rx="5"
          fill={PAPER}
          stroke={EDGE}
          strokeWidth="1.5"
        />
        <rect x="32" y="24" width="32" height="4" rx="2" fill={SOFT} />
        <rect x="32" y="34" width="22" height="4" rx="2" fill={SOFT} />
        <path
          d="M12 38 L48 60 L84 38 L84 70 Q84 76 78 76 L18 76 Q12 76 12 70 Z"
          fill={PAPER}
          stroke={EDGE}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M12 72 L38 54 M84 72 L58 54"
          stroke={EDGE}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/** Three empty boxes joined like an organization chart. */
function OrgBoxes() {
  return (
    <svg viewBox="0 0 96 84" width={96} height={84} aria-hidden>
      <path
        d="M48 28 V40 M22 52 V40 H74 V52"
        fill="none"
        stroke={MUTED}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
      <rect
        x="32"
        y="8"
        width="32"
        height="20"
        rx="6"
        fill={PAPER}
        stroke={EDGE}
        strokeWidth="1.5"
      />
      <rect x="40" y="16" width="16" height="4" rx="2" fill={SOFT} />
      <rect
        x="6"
        y="52"
        width="32"
        height="20"
        rx="6"
        fill="none"
        stroke={MUTED}
        strokeWidth="1.6"
        strokeDasharray="5 5"
        opacity="0.7"
      />
      <rect
        x="58"
        y="52"
        width="32"
        height="20"
        rx="6"
        fill="none"
        stroke={MUTED}
        strokeWidth="1.6"
        strokeDasharray="5 5"
        opacity="0.7"
      />
    </svg>
  );
}

/** A magnifying glass over a page with nothing on it. */
function Magnifier() {
  return (
    <svg viewBox="0 0 92 84" width={92} height={84} aria-hidden>
      <rect
        x="10"
        y="12"
        width="44"
        height="58"
        rx="6"
        fill={PAPER}
        stroke={EDGE}
        strokeWidth="1.5"
      />
      <rect x="19" y="24" width="26" height="4" rx="2" fill={SOFT} />
      <rect x="19" y="35" width="18" height="4" rx="2" fill={SOFT} />
      <circle
        cx="56"
        cy="46"
        r="16"
        fill={PAPER}
        fillOpacity="0.6"
        stroke={INK}
        strokeWidth="3"
      />
      <path
        d="M68 58 L82 72"
        stroke={INK}
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A round badge with a tick: everything is in. */
function DoneBadge() {
  return (
    <svg viewBox="0 0 88 84" width={88} height={84} aria-hidden>
      <circle cx="44" cy="44" r="28" fill={OK} opacity="0.16" />
      <circle cx="44" cy="44" r="28" fill="none" stroke={OK} strokeWidth="2" />
      <path
        d="M31 45 l9 9 l17 -19"
        fill="none"
        stroke={OK}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="76" cy="14" r="2" fill={MUTED} />
      <circle cx="12" cy="20" r="1.4" fill={MUTED} />
    </svg>
  );
}

const SCENES: Record<
  Exclude<BuddySceneName, "team">,
  { prop: () => React.ReactNode; expression: Expression; after?: boolean }
> = {
  "no-reports": { prop: PageAndPencil, expression: "neutral" },
  "no-tasks": { prop: Checklist, expression: "neutral" },
  "no-announcements": { prop: Megaphone, expression: "neutral" },
  "no-team": { prop: EmptySeats, expression: "neutral" },
  "no-invitations": { prop: Envelope, expression: "neutral" },
  "no-departments": { prop: OrgBoxes, expression: "neutral" },
  "no-results": { prop: Magnifier, expression: "neutral" },
  "all-done": { prop: DoneBadge, expression: "neutral" },
  // The buddy stands in front of the doorway.
  welcome: { prop: Door, expression: "neutral", after: true },
};

const TEAM_SEEDS = ["sage", "coral", "teal", "amber", "violet"];

export function BuddyScene({
  name,
  avatar,
  seed,
  className,
}: {
  name: BuddySceneName;
  /** A saved buddy to show instead of the signed-in person's (onboarding). */
  avatar?: unknown;
  /** Seed for that buddy's defaults, normally the person's id. */
  seed?: string;
  className?: string;
}) {
  const mine = useSignedInBuddy();
  const buddy = useMemo(
    () => (seed ? sanitizeAvatar(avatar, seed) : mine),
    [avatar, seed, mine],
  );

  if (name === "team") {
    // Sign-in: nobody is signed in yet, so a small crowd of default buddies.
    return (
      <span
        className={cn("relative inline-flex flex-col items-center", className)}
        aria-hidden
      >
        <span className="flex items-end -space-x-3">
          {TEAM_SEEDS.map((teamSeed, index) => (
            <span
              key={teamSeed}
              className={cn(index % 2 === 1 && "-translate-y-3")}
            >
              <MascotStatic
                avatar={defaultAvatar(teamSeed)}
                size={index === 2 ? 68 : 58}
                expression="neutral"
              />
            </span>
          ))}
        </span>
      </span>
    );
  }

  const scene = SCENES[name];
  const Prop = scene.prop;
  return (
    <span
      className={cn("relative inline-flex flex-col items-center", className)}
      aria-hidden
    >
      <span className="flex items-end">
        {scene.after ? (
          <>
            <Prop />
            <span className="-ml-14 translate-y-1">
              <MascotStatic
                avatar={buddy}
                size={84}
                expression={scene.expression}
              />
            </span>
          </>
        ) : (
          <>
            <MascotStatic
              avatar={buddy}
              size={84}
              expression={scene.expression}
            />
            <span className="-ml-1">
              <Prop />
            </span>
          </>
        )}
      </span>
      {/* One soft shadow under the pair, so they stand on the same ground. */}
      <span className="mt-1 h-2 w-4/5 rounded-[50%] bg-foreground/10 blur-[3px]" />
    </span>
  );
}
