/** Currencies the agency invoices in. Add here to offer more. */
export const CURRENCIES = ["PKR", "USD", "GBP", "EUR", "AED", "SAR", "CAD", "AUD"] as const;

export function isCurrency(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}

/**
 * "PKR 150,000.00": the code, a space, grouped thousands, always two
 * decimals. Done by hand rather than Intl so the server and every browser
 * print the same string (Node's ICU and Chrome's differ on PKR and AED,
 * which showed up as hydration errors). Also what the PDFs use.
 */
export function formatMoney(amount: number, currency: string): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const sign = value < 0 ? "-" : "";
  const fixed = Math.abs(value).toFixed(2);
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${currency} ${grouped}.${fraction}`;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface Totals {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
}

/** Subtotal of the lines, less the discount, then tax on what remains. */
export function invoiceTotals(
  items: { quantity: number; unitPrice: number }[],
  discountAmount: number,
  taxRate: number,
): Totals {
  const subtotal = round2(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  const discount = Math.min(Math.max(round2(discountAmount), 0), subtotal);
  const taxable = round2(subtotal - discount);
  const taxAmount = round2((taxable * Math.max(taxRate, 0)) / 100);
  return { subtotal, discountAmount: discount, taxAmount, total: round2(taxable + taxAmount) };
}

/** INV-2026-007: per year, per organization. */
/** The date style: ID26-1124-01 = prefix, two-digit year, issue month and day, then the count that day. */
export function dateInvoiceBase(prefix: string, issueDate: string): string {
  return `${prefix || "ID"}${issueDate.slice(2, 4)}-${issueDate.slice(5, 7)}${issueDate.slice(8, 10)}-`;
}

export function nextDateInvoiceNumber(prefix: string, issueDate: string, lastNumber: string | null): string {
  const base = dateInvoiceBase(prefix, issueDate);
  const last = lastNumber && lastNumber.startsWith(base) ? Number(lastNumber.slice(base.length)) : 0;
  return `${base}${String((Number.isFinite(last) ? last : 0) + 1).padStart(2, "0")}`;
}

export function nextInvoiceNumber(prefix: string, year: number, lastNumber: string | null): string {
  const base = `${prefix || "INV"}-${year}-`;
  const last = lastNumber && lastNumber.startsWith(base) ? Number(lastNumber.slice(base.length)) : 0;
  return `${base}${String((Number.isFinite(last) ? last : 0) + 1).padStart(3, "0")}`;
}
