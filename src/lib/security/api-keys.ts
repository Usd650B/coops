import { createHash, randomBytes } from "node:crypto";

/**
 * Organization API keys: "coops_" + 40 base32 characters (200 bits). Only the SHA-256 hash
 * is stored; the prefix (first 12 characters) is shown so people can tell keys apart.
 */

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
export const API_KEY_PATTERN = /^coops_[a-z2-7]{40}$/;

export function generateApiKey(): {
  key: string;
  prefix: string;
  hash: string;
} {
  const bytes = randomBytes(40);
  let body = "";
  for (const b of bytes) body += ALPHABET[b & 31];
  const key = `coops_${body}`;
  return { key, prefix: key.slice(0, 12), hash: hashApiKey(key) };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Extracts a well-formed key from an Authorization header ("Bearer coops_…"). */
export function apiKeyFromHeader(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  const key = m?.[1];
  return key && API_KEY_PATTERN.test(key) ? key : null;
}
