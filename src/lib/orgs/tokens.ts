import { createHash, randomBytes } from "node:crypto";

/** 256-bit URL-safe token. Only its SHA-256 hash is stored in the database. */
export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export const INVITE_TTL_DAYS = 7;
