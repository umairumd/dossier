import type { TaskStatus } from "@/types/task";
import type { ClientEventImportance, ClientEventKind, ClientEventType } from "./events";
import type { Discipline, RuleAudience } from "./disciplines";

// Shapes the client pages work with (the rebuilt client: timeline, rules,
// contacts, channels, services, deliverables). Shared by server and browser.

export type NoteKind = "general" | "meeting" | "feedback" | "strategy" | "branding" | "scope";

export const NOTE_KINDS: { key: NoteKind; label: string }[] = [
  { key: "general", label: "General" },
  { key: "meeting", label: "Meeting notes" },
  { key: "feedback", label: "Client feedback" },
  { key: "strategy", label: "Strategy" },
  { key: "branding", label: "Branding" },
  { key: "scope", label: "Scope change" },
];

export interface TimelinePerson {
  id: string;
  name: string;
  avatar: unknown | null;
}

export interface TimelineFile {
  id: string;
  name: string;
  contentType: string;
}

export interface TimelineNote {
  id: string;
  kind: NoteKind;
  body: string;
  pinned: boolean;
  mentions: TimelinePerson[];
  files: TimelineFile[];
  editedAt: string | null;
  /** The note was turned into this rule. */
  ruleId: string | null;
}

export interface TimelineEvent {
  id: string;
  type: ClientEventType;
  kind: ClientEventKind;
  importance: ClientEventImportance;
  actor: TimelinePerson | null;
  actorName: string | null;
  entityType: string | null;
  entityId: string | null;
  data: Record<string, unknown>;
  createdAt: string;
  /** Set for note.posted while the note exists. */
  note: TimelineNote | null;
}

export interface TimelinePage {
  events: TimelineEvent[];
  /** Pass back to load older; null when there is nothing older. */
  cursor: string | null;
}

export interface TimelineFilter {
  kinds?: ClientEventKind[];
  milestonesOnly?: boolean;
  actorId?: string | null;
  /** YYYY-MM-DD, inclusive, in the organisation's time zone. */
  from?: string | null;
  to?: string | null;
}

export interface ClientRule {
  id: string;
  body: string;
  discipline: RuleAudience;
  pinned: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ContactChannel = "email" | "whatsapp" | "phone" | "other";
export type ContactApproval = "content" | "invoices" | "technical" | "strategy";

export const CONTACT_APPROVALS: { key: ContactApproval; label: string }[] = [
  { key: "content", label: "Content" },
  { key: "invoices", label: "Invoices" },
  { key: "technical", label: "Technical" },
  { key: "strategy", label: "Strategy" },
];

export interface ClientContact {
  id: string;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  preferredChannel: ContactChannel | null;
  approves: ContactApproval[];
  notes: string | null;
  isPrimary: boolean;
  updatedAt: string;
}

export type ChannelPlatform =
  | "instagram" | "facebook" | "linkedin" | "tiktok" | "youtube" | "x" | "pinterest" | "google_business" | "website" | "other";

export const CHANNEL_PLATFORMS: { key: ChannelPlatform; label: string }[] = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
  { key: "x", label: "X" },
  { key: "pinterest", label: "Pinterest" },
  { key: "google_business", label: "Google Business" },
  { key: "website", label: "Website" },
  { key: "other", label: "Other" },
];

export interface ClientChannel {
  id: string;
  platform: ChannelPlatform;
  handle: string | null;
  url: string | null;
  cadence: string | null;
  notes: string | null;
  /** The login's name in the vault (never the secret). */
  vaultEntryId: string | null;
  vaultEntryLabel: string | null;
  updatedAt: string;
}

export type ServiceType = "social" | "ads" | "web" | "seo" | "content" | "design" | "video" | "strategy" | "other";
export type ServiceStatus = "planned" | "active" | "paused" | "ended";
export type PriceCycle = "monthly" | "quarterly" | "yearly" | "one_off" | "project";
export type PlanCadence = "weekly" | "monthly" | "one_off";

export const SERVICE_TYPES: { key: ServiceType; label: string }[] = [
  { key: "social", label: "Social media" },
  { key: "ads", label: "Ads" },
  { key: "web", label: "Website" },
  { key: "seo", label: "SEO" },
  { key: "content", label: "Content" },
  { key: "design", label: "Design" },
  { key: "video", label: "Video" },
  { key: "strategy", label: "Strategy" },
  { key: "other", label: "Other" },
];

export const SERVICE_STATUSES: { key: ServiceStatus; label: string }[] = [
  { key: "planned", label: "Planned" },
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "ended", label: "Ended" },
];

export const PRICE_CYCLES: { key: PriceCycle; label: string }[] = [
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Quarterly" },
  { key: "yearly", label: "Yearly" },
  { key: "one_off", label: "One-off" },
  { key: "project", label: "Per project" },
];

export const PLAN_CADENCES: { key: PlanCadence; label: string }[] = [
  { key: "monthly", label: "a month" },
  { key: "weekly", label: "a week" },
  { key: "one_off", label: "once" },
];

export interface ServicePrice {
  amount: number | null;
  currency: string | null;
  cycle: PriceCycle;
  invoiceLabel: string | null;
}

export interface DeliverablePlan {
  id: string;
  serviceId: string;
  title: string;
  quantity: number;
  cadence: PlanCadence;
  discipline: Discipline | null;
  channelIds: string[];
  specs: string | null;
  assigneeId: string | null;
  active: boolean;
  updatedAt: string;
}

export interface ClientService {
  id: string;
  name: string;
  type: ServiceType;
  status: ServiceStatus;
  startsOn: string | null;
  endsOn: string | null;
  leadId: string | null;
  notes: string | null;
  updatedAt: string;
  /** Only for people who bill the client; null otherwise. */
  price: ServicePrice | null;
  plans: DeliverablePlan[];
}

export type DeliverableStage = "todo" | "in_progress" | "internal_review" | "client_review" | "changes" | "approved" | "delivered";

export const DELIVERABLE_STAGES: { key: DeliverableStage; label: string; short: string }[] = [
  { key: "todo", label: "To do", short: "To do" },
  { key: "in_progress", label: "In progress", short: "Doing" },
  { key: "internal_review", label: "Internal review", short: "Review" },
  { key: "client_review", label: "With the client", short: "Client" },
  { key: "changes", label: "Changes asked", short: "Changes" },
  { key: "approved", label: "Approved", short: "Approved" },
  { key: "delivered", label: "Delivered", short: "Done" },
];

/** The task status a stage shows as on task boards. */
export function stageToStatus(stage: DeliverableStage): TaskStatus {
  if (stage === "todo") return "todo";
  // Approved is finished work for the person doing it; posting it is the account side's.
  if (stage === "delivered" || stage === "approved") return "done";
  return "in_progress";
}

export interface Deliverable {
  id: string;
  title: string;
  stage: DeliverableStage;
  serviceId: string | null;
  planId: string | null;
  period: string | null;
  dueDate: string | null;
  owner: TimelinePerson | null;
  revisions: number;
  commentCount: number;
  fileCount: number;
  stepsDone: number;
  stepsTotal: number;
}

export interface BriefingStatus {
  /** When the brand kit or a pinned rule last changed. */
  updatedAt: string | null;
  /** When this person last confirmed reading it. */
  readAt: string | null;
  upToDate: boolean;
}
