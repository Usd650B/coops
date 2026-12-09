"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { fieldErrors } from "@/lib/validation/auth";
import { generateApiKey } from "@/lib/security/api-keys";
import {
  encryptSecret,
  secretsConfigured,
  SecretsNotConfiguredError,
} from "@/lib/security/secrets";
import { buildConnector, ConnectorError } from "@/lib/connectors";
import { normalizePrefix } from "@/lib/connectors/amazon-connect";
import { AWS_REGIONS, GENESYS_ENVIRONMENTS } from "@/lib/connectors/options";
import { pollConnection } from "@/lib/calls/ingest";
import { enqueueTranscription } from "@/lib/jobs/enqueue";
import type { Json } from "@/lib/supabase/database.types";
import type { FormState } from "@/app/(auth)/actions";

/**
 * Phone-system connections, API keys and audit limits. Writes use the service role after
 * an explicit permission check: these tables hold secrets members must never read.
 */

async function guard(orgId: string, permission: Permission) {
  if (!z.string().uuid().safeParse(orgId).success) return null;
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  if (!m || !can(m.role, permission)) return null;
  return { user, org: m.organization };
}

type Result = { ok: true; message?: string } | { ok: false; message: string };

function refresh(slug: string) {
  revalidatePath(`/app/${slug}/settings/connections`);
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------
export async function createApiKey(
  orgId: string,
  name: string,
): Promise<{ ok: true; key: string } | { ok: false; message: string }> {
  const ctx = await guard(orgId, "integrations.manage");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  const label = name.trim().slice(0, 60);
  if (!label)
    return {
      ok: false,
      message: "Give the key a name, such as your PBX's name.",
    };
  const admin = createAdminClient();
  const { count } = await admin
    .from("api_keys")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .is("revoked_at", null);
  if ((count ?? 0) >= 20)
    return {
      ok: false,
      message: "Up to 20 active keys. Revoke one you no longer use.",
    };
  const { key, prefix, hash } = generateApiKey();
  const { data, error } = await admin
    .from("api_keys")
    .insert({
      org_id: orgId,
      name: label,
      prefix,
      key_hash: hash,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error)
    return { ok: false, message: "Couldn't create the key. Try again." };
  await audit({
    action: "api_key.created",
    actorId: ctx.user.id,
    orgId,
    entityType: "api_key",
    entityId: data.id,
    metadata: { name: label, prefix },
  });
  refresh(ctx.org.slug);
  return { ok: true, key };
}

export async function revokeApiKey(
  orgId: string,
  keyId: string,
): Promise<Result> {
  const ctx = await guard(orgId, "integrations.manage");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  const { error } = await createAdminClient()
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("org_id", orgId)
    .is("revoked_at", null);
  if (error) return { ok: false, message: "Couldn't revoke the key." };
  await audit({
    action: "api_key.revoked",
    actorId: ctx.user.id,
    orgId,
    entityType: "api_key",
    entityId: keyId,
  });
  refresh(ctx.org.slug);
  return { ok: true, message: "Key revoked. Requests using it now fail." };
}

// ---------------------------------------------------------------------------
// Pull connections
// ---------------------------------------------------------------------------

const name = z.string().trim().min(1, "Give the connection a name").max(60);
const amazonSchema = z.object({
  orgId: z.string().uuid(),
  kind: z.literal("amazon_connect"),
  name,
  region: z.enum(AWS_REGIONS, { message: "Choose the instance's region" }),
  instanceId: z
    .string()
    .trim()
    .transform((v) => /instance\/([0-9a-f-]{36})/i.exec(v)?.[1] ?? v)
    .pipe(z.string().uuid("Paste the instance ID or ARN")),
  bucket: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "Enter the S3 bucket name"),
  prefix: z
    .string()
    .trim()
    .min(1, "Enter the call recordings path")
    .max(300)
    .transform(normalizePrefix),
  accessKeyId: z
    .string()
    .trim()
    .regex(/^[A-Z0-9]{16,128}$/, "Enter the access key ID (starts with AKIA)"),
  secretAccessKey: z
    .string()
    .trim()
    .min(20, "Enter the secret access key")
    .max(200),
});
const genesysSchema = z.object({
  orgId: z.string().uuid(),
  kind: z.literal("genesys_cloud"),
  name,
  environment: z.enum(
    GENESYS_ENVIRONMENTS.map((e) => e.domain) as [string, ...string[]],
    { message: "Choose your Genesys Cloud region" },
  ),
  clientId: z.string().trim().uuid("Enter the OAuth client ID"),
  clientSecret: z.string().trim().min(10, "Enter the client secret").max(200),
});

/** Echo the form back without the secrets, so a failed save doesn't wipe it. */
function nonSecret(raw: Record<string, FormDataEntryValue>) {
  return Object.fromEntries(
    Object.entries(raw)
      .filter(
        ([k, v]) =>
          typeof v === "string" &&
          k !== "secretAccessKey" &&
          k !== "clientSecret",
      )
      .map(([k, v]) => [k, String(v)]),
  );
}

export async function createConnection(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const raw = Object.fromEntries(formData);
  const parsed =
    raw.kind === "amazon_connect"
      ? amazonSchema.safeParse(raw)
      : genesysSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: fieldErrors(parsed.error), values: nonSecret(raw) };
  }
  const d = parsed.data;
  const ctx = await guard(d.orgId, "integrations.manage");
  if (!ctx) return { message: "You don't have permission to add connections." };
  if (!secretsConfigured())
    return { message: new SecretsNotConfiguredError().message };

  const [config, secret] =
    d.kind === "amazon_connect"
      ? [
          {
            region: d.region,
            instanceId: d.instanceId,
            bucket: d.bucket,
            prefix: d.prefix,
          },
          { accessKeyId: d.accessKeyId, secretAccessKey: d.secretAccessKey },
        ]
      : [
          { environment: d.environment },
          { clientId: d.clientId, clientSecret: d.clientSecret },
        ];

  let notes: string[] = [];
  try {
    notes = (await buildConnector(d.kind, config, secret).test()).notes;
  } catch (err) {
    return {
      message:
        err instanceof ConnectorError
          ? `Couldn't connect: ${err.message}`
          : "Couldn't reach the phone system. Check the details and try again.",
      values: nonSecret(raw),
    };
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("phone_connections")
    .insert({
      org_id: d.orgId,
      kind: d.kind,
      name: d.name,
      config: config as Json,
      secret_ciphertext: encryptSecret(JSON.stringify(secret), d.orgId),
      created_by: ctx.user.id,
      cursor: { since: new Date().toISOString() } as Json,
    })
    .select("id")
    .single();
  if (error) {
    logger.error("connection.create_failed", {
      tenant_id: d.orgId,
      err: error.message,
    });
    return { message: "Couldn't save the connection. Try again." };
  }
  await audit({
    action: "connection.created",
    actorId: ctx.user.id,
    orgId: d.orgId,
    entityType: "phone_connection",
    entityId: data.id,
    metadata: { kind: d.kind, name: d.name },
  });
  refresh(ctx.org.slug);
  return {
    ok: true,
    message: [
      "Connected. New calls will arrive every few minutes.",
      ...notes,
    ].join(" "),
  };
}

export async function syncConnectionNow(
  orgId: string,
  connectionId: string,
): Promise<Result> {
  const ctx = await guard(orgId, "integrations.manage");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  const { data: conn } = await createAdminClient()
    .from("phone_connections")
    .select("id")
    .eq("id", connectionId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!conn) return { ok: false, message: "Connection not found." };
  try {
    const result = await pollConnection(connectionId);
    if ("error" in result && result.error)
      return { ok: false, message: result.error };
    if (result.audited.length)
      await enqueueTranscription(
        result.audited.map((id) => ({ id, orgId })),
        "upload",
      );
    refresh(ctx.org.slug);
    return {
      ok: true,
      message: result.found
        ? `${result.found} new call${result.found === 1 ? "" : "s"}, ${result.audited.length} to audit.`
        : "No new calls since the last sync.",
    };
  } catch (err) {
    logger.error("connection.sync_now_failed", {
      tenant_id: orgId,
      err: String(err),
    });
    return { ok: false, message: "Sync failed. Try again in a minute." };
  }
}

export async function setConnectionPaused(
  orgId: string,
  connectionId: string,
  paused: boolean,
): Promise<Result> {
  const ctx = await guard(orgId, "integrations.manage");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  const { error } = await createAdminClient()
    .from("phone_connections")
    .update({ status: paused ? "paused" : "active", last_error: null })
    .eq("id", connectionId)
    .eq("org_id", orgId);
  if (error) return { ok: false, message: "Couldn't update the connection." };
  await audit({
    action: paused ? "connection.paused" : "connection.resumed",
    actorId: ctx.user.id,
    orgId,
    entityType: "phone_connection",
    entityId: connectionId,
  });
  refresh(ctx.org.slug);
  return { ok: true, message: paused ? "Paused." : "Resumed." };
}

export async function deleteConnection(
  orgId: string,
  connectionId: string,
): Promise<Result> {
  const ctx = await guard(orgId, "integrations.manage");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  const { error } = await createAdminClient()
    .from("phone_connections")
    .delete()
    .eq("id", connectionId)
    .eq("org_id", orgId);
  if (error) return { ok: false, message: "Couldn't remove the connection." };
  await audit({
    action: "connection.deleted",
    actorId: ctx.user.id,
    orgId,
    entityType: "phone_connection",
    entityId: connectionId,
  });
  refresh(ctx.org.slug);
  return {
    ok: true,
    message: "Connection removed. Calls already received stay in Coops.",
  };
}

// ---------------------------------------------------------------------------
// Audit limits
// ---------------------------------------------------------------------------
const period = z.enum(["day", "week", "month"]);
const optionalInt = (min: number, max: number, msg: string) =>
  z
    .string()
    .optional()
    .transform((v) => (v ?? "").replace(/[\s,]/g, ""))
    .refine((v) => v === "" || /^\d+$/.test(v), msg)
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (v >= min && v <= max), msg);

const policySchema = z
  .object({
    orgId: z.string().uuid(),
    mode: z.enum(["all", "sample"]),
    samplePercent: optionalInt(1, 100, "A whole number from 1 to 100"),
    capCount: optionalInt(1, 10_000_000, "A whole number, at least 1"),
    capPeriod: period,
    agentMinimum: optionalInt(1, 1000, "A whole number from 1 to 1,000"),
    agentMinimumPeriod: period,
    minDurationSeconds: optionalInt(0, 3600, "Seconds, from 0 to 3,600"),
    applyToUploads: z
      .string()
      .optional()
      .transform((v) => v === "on"),
  })
  .refine(
    (p) => p.mode === "all" || p.samplePercent !== null || p.capCount !== null,
    { message: "Set a percentage, a limit, or both", path: ["capCount"] },
  );

export async function saveAuditPolicy(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const parsed = policySchema.safeParse(raw);
  if (!parsed.success)
    return { errors: fieldErrors(parsed.error), values: raw };
  const p = parsed.data;
  const ctx = await guard(p.orgId, "org.manage");
  if (!ctx)
    return { message: "Only owners and admins can change audit limits." };
  const row = {
    org_id: p.orgId,
    mode: p.mode,
    sample_percent: p.mode === "sample" ? p.samplePercent : null,
    cap_count: p.mode === "sample" ? p.capCount : null,
    cap_period: p.capPeriod,
    agent_minimum: p.mode === "sample" ? p.agentMinimum : null,
    agent_minimum_period: p.agentMinimumPeriod,
    min_duration_seconds: p.minDurationSeconds ?? 0,
    apply_to_uploads: p.mode === "sample" && p.applyToUploads,
    updated_by: ctx.user.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = await createAdminClient()
    .from("audit_policies")
    .upsert(row, { onConflict: "org_id" });
  if (error)
    return {
      message: "Couldn't save the audit limits. Try again.",
      values: raw,
    };
  await audit({
    action: "audit_policy.updated",
    actorId: ctx.user.id,
    orgId: p.orgId,
    metadata: row as unknown as Record<string, Json>,
  });
  revalidatePath(`/app/${ctx.org.slug}/settings/audit-limits`);
  return {
    ok: true,
    message: "Audit limits saved. They apply to calls arriving from now on.",
  };
}
