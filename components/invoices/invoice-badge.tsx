import { Badge } from "@/components/ui/badge";
import type { Invoice } from "@/lib/clients/types";

export const INVOICE_STATUS: Record<Invoice["status"], { label: string; variant: "neutral" | "info" | "success" | "danger" }> = {
  draft: { label: "Draft", variant: "neutral" },
  sent: { label: "Sent", variant: "info" },
  paid: { label: "Paid", variant: "success" },
  void: { label: "Void", variant: "neutral" },
};

export function InvoiceStatusBadge({ invoice }: { invoice: Pick<Invoice, "status" | "overdue"> }) {
  if (invoice.overdue) return <Badge variant="danger">Overdue</Badge>;
  const meta = INVOICE_STATUS[invoice.status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
