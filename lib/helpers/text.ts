export function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

// Leading tokens that are not what people call someone: initials ("M.",
// "A"), and short titles ("Dr.", "Md.").
const NOT_A_NAME = /^(?:[A-Za-z]\.?|[A-Za-z]{2,3}\.)$/;

/**
 * The name to call someone by: "Raveeha Sajid" -> "Raveeha",
 * "M. Umair Masood" -> "Umair". Empty string when there is no name, so
 * callers can add their own fallback (`firstName(name) || "They"`).
 */
export function firstName(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  return parts.find((part) => !NOT_A_NAME.test(part)) ?? parts[0];
}
