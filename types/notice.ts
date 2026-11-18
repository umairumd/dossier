import type { HandbookAudience } from "@/types/handbook";

export type NoticeKind = "announcement" | "personal";

/** How long after posting the author can still change the title and message. */
export const NOTICE_EDIT_WINDOW_MS = 60 * 60 * 1000;

/** A posted notice as the reader sees it. */
export interface NoticeFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  bodyMd: string;
  createdBy: string | null;
  createdByName: string | null;
  /** Raw profiles.avatar json of the author, for their buddy. */
  createdByAvatar?: unknown;
  targetProfileId: string | null;
  targetName: string | null;
  requiresAck: boolean;
  pinnedUntil: string | null;
  endsAt: string | null;
  publishedAt: string | null;
  /** Title or message changed after posting. */
  editedAt: string | null;
  archivedAt: string | null;
  audiences: HandbookAudience[];
  /** Files posted with it. */
  files?: NoticeFile[];
  /** The viewer's own state. */
  seenAt: string | null;
  dismissedAt: string | null;
  acknowledgedAt: string | null;
  /** False when the viewer only sees it as an owner or admin; unset elsewhere. */
  addressedToMe?: boolean;
}

export type NoticeRuleKey =
  | "missed_reports"
  | "over_balance"
  | "leave_low"
  | "late_often"
  | "handbook_unconfirmed"
  | "profile_missing";

export interface NoticeRuleSetting {
  rule: NoticeRuleKey;
  enabled: boolean;
  threshold: number | null;
}

/** An automatic notice, worked out on the server for one viewer. */
export interface AutoNotice {
  /** Stable per period, e.g. "late_often:2026-10"; used to dismiss. */
  key: string;
  rule: NoticeRuleKey;
  group: "action" | "warning" | "news" | "other";
  title: string;
  meta?: string;
  href?: string;
  actionLabel?: string;
  /** Avatar to show instead of an icon. */
  personId?: string;
  dismissible: boolean;
}

/** How an announcement is landing, for its author, owners and admins. */
export interface NoticeProgress {
  /** People it's addressed to (the author not counted). */
  total: number;
  seen: number;
  acknowledged: number;
  /** First names of people who still need to confirm (or haven't seen it). */
  waitingNames: string[];
  waitingCount: number;
}
