import { parseSalary } from "./schema";

// Small display helpers for hiring pages. Pure.

/** "okara" and "OKARA" both read "Okara". Leaves mixed case alone. */
export function cityName(city: string | null | undefined): string | null {
  const value = (city ?? "").trim();
  if (!value) return null;
  if (value !== value.toLowerCase() && value !== value.toUpperCase()) return value;
  return value.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
}

/** A WhatsApp chat link for a Pakistani or international number, or null. */
export function whatsappLink(phone: string | null | undefined): string | null {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) digits = `92${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}

/** "Today", "Yesterday", "5 days ago", then the date. */
export function appliedAgo(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  const days = Math.floor((now - date.getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: date.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/** "40,000 – 60,000", "40,000", or null. */
export function salaryRange(min: number | null, max: number | null): string | null {
  const fmt = (value: number) => value.toLocaleString("en-US");
  if (min !== null && max !== null && max !== min) return `${fmt(min)} – ${fmt(max)}`;
  if (min !== null) return fmt(min);
  if (max !== null) return `up to ${fmt(max)}`;
  return null;
}

/**
 * A salary for display. Clear PKR amounts are formatted; other currencies
 * show with their code; anything else shows as the applicant wrote it.
 */
export function salaryDisplay(min: number | null, max: number | null, raw: string | null): { text: string; plain: boolean; title?: string } | null {
  const pkr = salaryRange(min, max);
  if (pkr) return { text: pkr, plain: false, title: raw ?? undefined };
  if (!raw?.trim()) return null;
  const parsed = parseSalary(raw);
  if (parsed.clear && parsed.min !== null && parsed.currency !== "PKR") {
    return { text: `${parsed.currency} ${salaryRange(parsed.min, parsed.max)}${parsed.orMore ? "+" : ""}`, plain: false, title: raw };
  }
  // Their own words: "negotiable", "depends on the work", "500" with no currency.
  return { text: raw.trim(), plain: true, title: raw };
}
