import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { serverEnv } from "@/lib/env";

/**
 * AES-256-GCM for credentials Coops must be able to read back (phone-system connections).
 * Format: "v1.<iv>.<tag>.<ciphertext>", each part base64url. The org id is bound as
 * additional authenticated data, so a ciphertext copied to another org won't decrypt.
 */

export class SecretsNotConfiguredError extends Error {
  constructor() {
    super(
      "Phone-system connections aren't set up on this server yet (CONNECTOR_SECRET_KEY is missing).",
    );
    this.name = "SecretsNotConfiguredError";
  }
}

function key(): Buffer {
  const raw = serverEnv().CONNECTOR_SECRET_KEY;
  if (!raw) throw new SecretsNotConfiguredError();
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32)
    throw new Error("CONNECTOR_SECRET_KEY must be 32 bytes, base64-encoded.");
  return buf;
}

export function secretsConfigured(): boolean {
  return Boolean(serverEnv().CONNECTOR_SECRET_KEY);
}

export function encryptSecret(plain: string, orgId: string): string {
  return encryptWithKey(plain, orgId, key());
}

export function decryptSecret(token: string, orgId: string): string {
  return decryptWithKey(token, orgId, key());
}

export function encryptWithKey(plain: string, aad: string, k: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url"),
  ].join(".");
}

export function decryptWithKey(token: string, aad: string, k: Buffer): string {
  const [v, iv, tag, data] = token.split(".");
  if (v !== "v1" || !iv || !tag || data === undefined)
    throw new Error("Unreadable secret.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    k,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
