// Cleaning an invoice from the editor: shared by the save actions and the live preview.
import { invoiceTotals, isCurrency, round2 } from "@/lib/clients/money";

export interface InvoiceItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface InvoiceInput {
  clientId: string;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  period: string;
  discountAmount: number;
  taxRate: number;
  notes: string;
  bankAccountId: string | null;
  items: InvoiceItemInput[];
}

const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

function cleanItems(items: InvoiceItemInput[]) {
  return (Array.isArray(items) ? items : [])
    .map((item, index) => ({
      position: index,
      description: typeof item.description === "string" ? item.description.trim().slice(0, 400) : "",
      quantity: round2(Math.max(0, num(item.quantity, 1))),
      unit_price: round2(num(item.unitPrice)),
    }))
    .filter((item) => item.description)
    .map((item) => ({ ...item, amount: round2(item.quantity * item.unit_price) }))
    .slice(0, 60);
}

export function cleanInvoiceInput(input: InvoiceInput) {
  const items = cleanItems(input.items);
  if (items.length === 0) return { error: "Add at least one line." } as const;
  if (!isCurrency(input.currency)) return { error: "Pick a currency." } as const;
  if (!isDate(input.issueDate)) return { error: "The issue date is missing." } as const;
  if (input.dueDate !== null && !isDate(input.dueDate)) return { error: "The due date isn't valid." } as const;
  const discount = round2(Math.max(0, num(input.discountAmount)));
  const taxRate = round2(Math.min(100, Math.max(0, num(input.taxRate))));
  const totals = invoiceTotals(items.map((i) => ({ quantity: i.quantity, unitPrice: i.unit_price })), discount, taxRate);
  return {
    items,
    row: {
      currency: input.currency,
      issue_date: input.issueDate,
      due_date: input.dueDate,
      period: typeof input.period === "string" && input.period.trim() ? input.period.trim().slice(0, 60) : null,
      discount_amount: totals.discountAmount,
      tax_rate: taxRate,
      subtotal: totals.subtotal,
      tax_amount: totals.taxAmount,
      total: totals.total,
      notes: typeof input.notes === "string" && input.notes.trim() ? input.notes.trim().slice(0, 4000) : null,
      bank_account_id: typeof input.bankAccountId === "string" && input.bankAccountId ? input.bankAccountId : null,
    },
  } as const;
}

