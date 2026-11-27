import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM with the key in VAULT_KEY (32 bytes, base64). The database
// only ever holds "v1:<iv>:<tag>:<ciphertext>", all base64. Without the key
// the vault refuses to store or show anything, loudly.

function key(): Buffer {
  const raw = process.env.VAULT_KEY;
  if (!raw) throw new Error("VAULT_KEY is not set.");
  const buffer = Buffer.from(raw, "base64");
  if (buffer.length !== 32) throw new Error("VAULT_KEY must be 32 bytes, base64 encoded.");
  return buffer;
}

export function isVaultConfigured(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unreadable vault entry.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}
