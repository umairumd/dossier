"use client";

import { useEffect, useId, useRef, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Tile, TileHeader } from "@/components/ui/tile";
import { cn } from "@/lib/utils";
import type { CompletionTrendPoint } from "@/types/team-insights";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const FULL = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function average(points: CompletionTrendPoint[]): number {
  if (points.length === 0) return 0;
  return Math.round(points.reduce((sum, point) => sum + point.completionPercentage, 0) / points.length);
}

export function CompletionLineChart({
  title,
  trend,
  previousAverage,
  today,
}: {
  title: string;
  trend: CompletionTrendPoint[];
  previousAverage: number | null;
  today: string;
}) {
  const avg = average(trend);
  const delta = previousAverage != null ? avg - previousAverage : null;
  const lowest = trend.reduce<CompletionTrendPoint | null>(
    (worst, point) => (!worst || point.completionPercentage < worst.completionPercentage ? point : worst),
    null,
  );
  const fullDays = trend.filter((point) => point.completionPercentage >= 100).length;

  return (
    // Fills the card it is given: beside a taller card the chart grows
    // instead of leaving empty space under it.
    <Tile surface="card" className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <TileHeader title={title} />
          <p className="text-xs text-muted-foreground">Last 30 working days</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className="text-[30px] font-semibold leading-none tracking-tight tabular-nums">{avg}%</p>
          {delta != null && (
            <p
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs tabular-nums",
                delta > 0
                  ? "bg-ok/12 text-ok"
                  : delta < 0
                    ? "bg-danger/12 text-danger"
                    : "bg-fill-active text-muted-foreground",
              )}
            >
              {delta > 0 ? <TrendingUp className="size-3.5" /> : delta < 0 ? <TrendingDown className="size-3.5" /> : null}
              {delta === 0 ? "No change" : `${Math.abs(delta)} pts`}
              <span className="text-muted-foreground">vs previous 30</span>
            </p>
          )}
        </div>
      </div>

      <Plot points={trend} today={today} />

      {trend.length > 0 && (
        <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3">
          <Fact
            label={trend[trend.length - 1].date === today ? "Today" : "Latest day"}
            value={`${trend[trend.length - 1].completionPercentage}%`}
          />
          <Fact label="Everyone in" value={`${fullDays} of ${trend.length} days`} />
          <Fact
            label="Lowest day"
            value={
              lowest
                ? `${lowest.completionPercentage}% · ${MONTH.format(new Date(`${lowest.date}T00:00:00Z`))}`
                : "–"
            }
          />
        </dl>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        Days off and people away aren&apos;t counted. Hover a day for details.
      </p>
    </Tile>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function Plot({ points, today }: { points: CompletionTrendPoint[]; today: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [boxHeight, setBoxHeight] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const gradientId = useId();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0]?.contentRect.width ?? 0);
      setBoxHeight(entries[0]?.contentRect.height ?? 0);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const height = Math.max(160, Math.round(boxHeight) || 200);
  const padL = 36;
  const padR = 16;
  const padT = 22;
  const padB = 28;
  const innerW = Math.max(0, width - padL - padR);
  const innerH = height - padT - padB;
  const xAt = (index: number) =>
    padL + (points.length <= 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  // When every day is in the upper half, the axis starts at 50% so the ups
  // and downs are readable instead of a line pressed against the top.
  const lowestValue = points.reduce((min, point) => Math.min(min, point.completionPercentage), 100);
  const floor = points.length > 0 && lowestValue >= 55 ? 50 : 0;
  const ticks = floor === 50 ? [50, 75, 100] : [0, 50, 100];
  const yAt = (value: number) =>
    padT + (1 - (Math.min(100, Math.max(floor, value)) - floor) / (100 - floor)) * innerH;

  const line = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${xAt(index).toFixed(1)} ${yAt(point.completionPercentage).toFixed(1)}`)
    .join(" ");
  const area =
    points.length > 0
      ? `${line} L ${xAt(points.length - 1).toFixed(1)} ${yAt(floor).toFixed(1)} L ${xAt(0).toFixed(1)} ${yAt(floor).toFixed(1)} Z`
      : "";
  const last = points.length - 1;
  const todayX = points.length ? xAt(last) : 0;

  function nearest(clientX: number) {
    const host = hostRef.current;
    if (!host || points.length === 0) return null;
    const rect = host.getBoundingClientRect();
    const local = clientX - rect.left;
    let best = 0;
    let bestDist = Infinity;
    for (let index = 0; index < points.length; index += 1) {
      const dist = Math.abs(xAt(index) - local);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    }
    return best;
  }

  const hover = active != null ? points[active] : null;

  return (
    <div
      ref={hostRef}
      className="relative mt-3 min-h-40 flex-1 outline-none md:min-h-[200px]"
      tabIndex={0}
      role="img"
      aria-label={
        hover
          ? `${FULL.format(new Date(`${hover.date}T00:00:00Z`))}, ${hover.completionPercentage} percent`
          : "Completion over the last 30 working days"
      }
      onPointerMove={(event) => setActive(nearest(event.clientX))}
      onPointerLeave={() => setActive(null)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        setActive((current) => {
          const start = current ?? last;
          const next = event.key === "ArrowRight" ? start + 1 : start - 1;
          return Math.min(last, Math.max(0, next));
        });
      }}
    >
      {width > 0 && points.length > 0 && (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="absolute inset-0 h-full w-full"
          style={{ color: "var(--status-ok)" }}
          aria-hidden
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity="0.22" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.slice(1).map((tick) => (
            <line
              key={tick}
              x1={padL}
              x2={width - padR}
              y1={yAt(tick)}
              y2={yAt(tick)}
              stroke="var(--foreground)"
              strokeOpacity={0.06}
            />
          ))}
          <line
            x1={padL}
            x2={width - padR}
            y1={yAt(floor)}
            y2={yAt(floor)}
            stroke="var(--foreground)"
            strokeOpacity={0.12}
          />
          {ticks.map((tick) => (
            <text
              key={tick}
              x={padL - 8}
              y={yAt(tick) + 4}
              textAnchor="end"
              fill="var(--muted-foreground)"
              fontSize={11}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {tick === 0 ? "0" : `${tick}%`}
            </text>
          ))}
          <path d={area} fill={`url(#${gradientId})`} />
          <path
            d={line}
            fill="none"
            pathLength={1}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            stroke="currentColor"
            className="motion-safe:[animation:completion-draw_400ms_ease-out]"
            style={{ strokeDasharray: 1 }}
          />
          {points.map((point, index) => {
            const x = xAt(index);
            const isEnd = index === last;
            const nearToday = todayX - x < 40;
            const show = isEnd || (index % 5 === 0 && !nearToday);
            if (!show) return null;
            const label =
              isEnd && point.date === today
                ? "Today"
                : MONTH.format(new Date(`${point.date}T00:00:00Z`));
            return (
              <text
                key={point.date}
                x={x}
                y={height - 8}
                textAnchor={isEnd ? "end" : "middle"}
                fill="var(--muted-foreground)"
                fontSize={11}
              >
                {label}
              </text>
            );
          })}
          {active != null && (
            <line
              x1={xAt(active)}
              x2={xAt(active)}
              y1={padT}
              y2={yAt(floor)}
              stroke="var(--foreground)"
              strokeOpacity={0.25}
            />
          )}
          {active != null && (
            <circle
              cx={xAt(active)}
              cy={yAt(points[active].completionPercentage)}
              r={4}
              fill="currentColor"
              className="stroke-card"
              strokeWidth={2}
            />
          )}
          <circle
            cx={xAt(last)}
            cy={yAt(points[last].completionPercentage)}
            r={5}
            fill="currentColor"
            className="stroke-card"
            strokeWidth={2}
          />
          <text
            x={xAt(last) - 8}
            y={yAt(points[last].completionPercentage) - 10}
            textAnchor="end"
            fill="var(--foreground)"
            fontSize={11}
            fontWeight={500}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {points[last].completionPercentage}%
          </text>
        </svg>
      )}
      {hover && active != null && (
        <div
          className={cn(
            "pointer-events-none absolute z-10 w-44 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-edge",
          )}
          style={{
            left: Math.min(Math.max(8, xAt(active) + 8), Math.max(8, width - 184)),
            top: 8,
          }}
        >
          <p className="font-medium">{FULL.format(new Date(`${hover.date}T00:00:00Z`))}</p>
          <p className="mt-0.5 tabular-nums">
            {hover.completionPercentage}%
            {hover.submitted != null && hover.expected != null
              ? ` · ${hover.submitted} of ${hover.expected} in`
              : ""}
          </p>
          {hover.missingNames && hover.missingNames.length > 0 && (
            <>
              <div className="my-1.5 h-px bg-edge" />
              <p className="text-muted-foreground">Missing: {hover.missingNames.join(", ")}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
