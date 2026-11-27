import { Badge } from "@/components/ui/badge";
import { CLIENT_STATUSES, HEALTH, type ClientStatus, type HealthStatus } from "@/lib/clients/types";

const TONE_VARIANT = { info: "info", ok: "success", warning: "warning", neutral: "neutral", danger: "danger" } as const;

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  const meta = CLIENT_STATUSES.find((s) => s.key === status) ?? CLIENT_STATUSES[0];
  return <Badge variant={TONE_VARIANT[meta.tone]}>{meta.label}</Badge>;
}

export function HealthBadge({ status, score }: { status: HealthStatus | null; score?: number | null }) {
  if (!status) return <span className="text-[13px] text-muted-foreground">No feedback yet</span>;
  const meta = HEALTH[status];
  return (
    <Badge variant={TONE_VARIANT[meta.tone]}>
      {meta.label}
      {typeof score === "number" ? <span className="opacity-80">{score}</span> : null}
    </Badge>
  );
}

const HEALTH_TEXT = { ok: "text-ok", warning: "text-warn", danger: "text-danger" } as const;

/** Health as a number for lists: the score large in its colour, the word small beside it. */
export function HealthScore({ status, score }: { status: HealthStatus | null; score?: number | null }) {
  if (!status) return <span className="text-[13px] text-muted-foreground">No feedback yet</span>;
  const meta = HEALTH[status];
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
      {typeof score === "number" ? (
        <span className={`text-lg leading-none font-semibold tabular-nums ${HEALTH_TEXT[meta.tone]}`}>{score}</span>
      ) : null}
      <span className={typeof score === "number" ? "text-xs text-muted-foreground" : `text-[13px] ${HEALTH_TEXT[meta.tone]}`}>{meta.label}</span>
    </span>
  );
}
