import type { Discipline } from "./disciplines";

/** Files one client may keep. */
export const MAX_CLIENT_FILES = 40;

export type ClientStatus = "prospect" | "active" | "paused" | "archived";
export type HealthStatus = "healthy" | "watch" | "at_risk";

export const CLIENT_STATUSES: { key: ClientStatus; label: string; tone: "info" | "ok" | "warning" | "neutral" }[] = [
  { key: "prospect", label: "Prospect", tone: "info" },
  { key: "active", label: "Active", tone: "ok" },
  { key: "paused", label: "Paused", tone: "warning" },
  { key: "archived", label: "Archived", tone: "neutral" },
];

export const HEALTH: Record<HealthStatus, { label: string; tone: "ok" | "warning" | "danger" }> = {
  healthy: { label: "Healthy", tone: "ok" },
  watch: { label: "Watch", tone: "warning" },
  at_risk: { label: "At risk", tone: "danger" },
};

/** A person who can be put on a client's crew. */
export interface ClientManager {
  id: string;
  full_name: string;
  avatar: unknown | null;
  /** Job title, e.g. "Project Manager". */
  designation?: string | null;
  /** Owners and admins have everything on every client. */
  leader?: boolean;
}

export type CrewRole = "lead" | "member";

/** Someone on a client's crew, with what they may open there. */
export interface CrewMember extends ClientManager {
  crewRole: CrewRole;
  /** Logins, Pricing and Internal notes (always true for owners and admins). */
  vault: boolean;
  /** Invoices and money (always true for owners and admins). */
  invoices: boolean;
  /** What they do on this client: design, social, dev … */
  discipline: Discipline | null;
}

export interface ClientRow {
  id: string;
  name: string;
  status: ClientStatus;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  location: string | null;
  currency: string;
  services: string[];
  summary: string | null;
  healthScore: number | null;
  healthStatus: HealthStatus | null;
  healthUpdatedAt: string | null;
  startedOn: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  /** The crew: leads first, then by name. */
  crew: CrewMember[];
  /** Latest thing that happened on the client, for the directory. */
  lastActivityAt: string | null;
  openInvoices: number;
  overdueInvoices: number;
}

export interface ClientSection {
  section: string;
  content: Record<string, unknown>;
  version: number;
  updatedBy: string | null;
  updatedByName: string | null;
  updatedAt: string;
}

export interface FeedbackQuestion {
  id: string;
  label: string;
  kind: "score" | "text";
}

export interface FeedbackEntry {
  id: string;
  entryDate: string;
  scores: Record<string, number | string>;
  notes: string | null;
  authorId: string | null;
  authorName: string | null;
  createdAt: string;
}

export interface VaultEntry {
  id: string;
  label: string;
  username: string | null;
  url: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceStatus = "draft" | "sent" | "paid" | "void";

export interface InvoiceItem {
  id: string;
  position: number;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Invoice {
  id: string;
  clientId: string;
  clientName: string;
  number: string;
  currency: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string | null;
  /** "November 2026": the billing period printed on the invoice. */
  period: string | null;
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  notes: string | null;
  bankAccountId: string | null;
  publicToken: string;
  sentAt: string | null;
  paidAt: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  items: InvoiceItem[];
  /** Sent, unpaid, past due. Derived, never stored. */
  overdue: boolean;
}

export type DocumentKind = "proposal" | "agreement";
export type DocumentStatus = "draft" | "sent" | "accepted" | "declined" | "archived";

export type DocumentBlock =
  | { id: string; type: "heading"; text: string }
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "list"; items: string[] }
  | { id: string; type: "pricing"; rows: { label: string; amount: number }[]; currency: string; note?: string };

export interface ClientDocument {
  id: string;
  clientId: string;
  clientName: string;
  kind: DocumentKind;
  title: string;
  status: DocumentStatus;
  blocks: DocumentBlock[];
  version: number;
  fromDocumentId: string | null;
  publicToken: string;
  sentAt: string | null;
  acceptedAt: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BankAccount {
  id: string;
  label: string;
  currency: string;
  holder: string;
  bank: string;
  /** Account / IBAN / routing lines, shown as given on the invoice. */
  details: string;
}

export interface BillingSettings {
  businessName: string;
  address: string;
  taxId: string;
  email: string;
  phone: string;
  /** Printed under the contact lines of the invoice, e.g. www.inomadigital.com */
  website: string;
  terms: string;
  invoicePrefix: string;
  /** year: INV-2026-001 (counts up per year). date: ID26-1124-01 (prefix, yy, issue mmdd, count that day). */
  numberStyle: "year" | "date";
  /** Days from issue to due for new invoices; null = due on receipt (no due date). */
  defaultDueDays: number | null;
  /** Off: no bank details on any invoice (no picker in the editor, nothing in the PDF). */
  showBankDetails: boolean;
  accounts: BankAccount[];
}
