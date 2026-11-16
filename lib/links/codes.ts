import { createHash, randomBytes } from "node:crypto";

// The codes Dossier puts in its own links (invitations, password resets).
// A code is a prefix plus 32 random bytes. Only its SHA-256 fingerprint is
// stored, so reading the database does not let anyone use a link.

export function newCode(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

export function fingerprint(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/** Matches a code made by newCode() with this prefix. */
export function codePattern(prefix: string): RegExp {
  return new RegExp(`^${prefix}[A-Za-z0-9_-]{43}$`);
}
