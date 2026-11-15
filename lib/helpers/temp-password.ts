import { randomInt } from "node:crypto";

// A one-time password for a new account, shown once to the owner or admin
// who invites the person. Four groups of four, e.g. "kT7m-Xq4p-9WnR-b3Yz":
// about 92 bits from the system's secure random source, easy to read aloud
// and type on a phone. Look-alike characters (0 O o, 1 l I) are left out.
// Every password has a lowercase letter, an uppercase letter, a digit and a
// symbol (the hyphens), so it passes Supabase's strictest password rule.

const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const ALPHABET = LOWER + UPPER + DIGITS;
const GROUPS = 4;
const GROUP_LENGTH = 4;

function pick(set: string): string {
  return set[randomInt(set.length)];
}

export function generateTempPassword(): string {
  const length = GROUPS * GROUP_LENGTH;
  for (;;) {
    const chars = Array.from({ length }, () => pick(ALPHABET));
    const text = chars.join("");
    // Redraw rather than patch a character in: every password stays
    // uniformly random among those that have all three kinds.
    if (!/[a-z]/.test(text) || !/[A-Z]/.test(text) || !/[0-9]/.test(text)) continue;
    const groups: string[] = [];
    for (let i = 0; i < length; i += GROUP_LENGTH) {
      groups.push(text.slice(i, i + GROUP_LENGTH));
    }
    return groups.join("-");
  }
}
