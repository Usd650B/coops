import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";
import { inspectAudioHeader } from "./audio-header";
import { audioMimeFor, storageFileName } from "./files";
import { CALLS_BUCKET } from "./pipeline";
import { safeDownload, UnsafeUrlError } from "@/lib/security/safe-download";
import {
  connectorFor,
  ConnectorError,
  matchAgentByIdentity,
  type DiscoveredCall,
} from "@/lib/connectors";
import type { CallSource, Json } from "@/lib/supabase/database.types";

/**
 * Calls that arrive from a phone system rather than the upload page: register the call,
 * decide whether it is audited (the organization's audit limits, enforced in Postgres), and
 * fetch its audio when needed. Service role only.
 */

const MAX_BYTES = 200 * 1024 * 1024;

function db() {
  return createAdminClient();
}

export type RegisterInput = {
  orgId: string;
  source: Exclude<CallSource, "upload">;
  connectionId?: string | null;
  externalRef?: string | null;
  filename: string;
  occurredAt?: string | null;
  durationMs?: number | null;
  direction?: "inbound" | "outbound" | null;
  queue?: string | null;
  customerRef?: string | null;
  agentId?: string | null;
  sourceRef: Record<string, string>;
  /** "uploading": the caller will PUT the audio itself; decide when it completes. */
  initialStatus?: "queued" | "uploading";
};

export type Registered = {
  id: string;
  status: string;
  audited: boolean;
  auditReason: string | null;
  duplicate: boolean;
};

/** Applies the audit limits to a call and sets its status. */
export async function decideAudit(
  callId: string,
): Promise<{ audited: boolean; reason: string }> {
  const supabase = db();
  const { data, error } = await supabase.rpc("decide_audit", {
    p_call_id: callId,
  });
  if (error) throw new Error(`Audit decision failed: ${error.message}`);
  const row = data?.[0] ?? { out_audited: true, out_reason: "all" };
  await supabase
    .from("calls")
    .update({ status: row.out_audited ? "queued" : "not_sampled" })
    .eq("id", callId);
  return { audited: row.out_audited, reason: row.out_reason };
}

export async function registerCall(input: RegisterInput): Promise<Registered> {
  const supabase = db();
  if (input.externalRef) {
    const { data: existing } = await supabase
      .from("calls")
      .select("id, status, audited, audit_reason")
      .eq("org_id", input.orgId)
      .eq("source", input.source)
      .eq("external_ref", input.externalRef)
      .maybeSingle();
    if (existing)
      return {
        id: existing.id,
        status: existing.status,
        audited: existing.audited,
        auditReason: existing.audit_reason,
        duplicate: true,
      };
  }
  const { data: call, error } = await supabase
    .from("calls")
    .insert({
      org_id: input.orgId,
      source: input.source,
      connection_id: input.connectionId ?? null,
      external_ref: input.externalRef ?? null,
      original_filename: input.filename.slice(0, 255) || "recording",
      occurred_at: input.occurredAt ?? null,
      duration_ms: input.durationMs ?? null,
      direction: input.direction ?? null,
      queue: input.queue ?? null,
      customer_ref: input.customerRef ?? null,
      agent_id: input.agentId ?? null,
      mime_type: audioMimeFor(input.filename),
      status: input.initialStatus ?? "queued",
      audited: false, // until decide_audit runs, so it doesn't count toward the limit
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505" && input.externalRef) return registerCall(input); // lost a race with an identical request
    throw new Error(`Couldn't save the call: ${error.message}`);
  }
  await supabase
    .from("call_source_refs")
    .insert({
      call_id: call.id,
      org_id: input.orgId,
      data: input.sourceRef as Json,
    });

  if (input.initialStatus === "uploading")
    return {
      id: call.id,
      status: "uploading",
      audited: false,
      auditReason: null,
      duplicate: false,
    };
  const decision = await decideAudit(call.id);
  return {
    id: call.id,
    status: decision.audited ? "queued" : "not_sampled",
    audited: decision.audited,
    auditReason: decision.reason,
    duplicate: false,
  };
}

/** Refs this org already has for a source (used to skip known calls before enrichment). */
export async function knownRefs(
  orgId: string,
  source: CallSource,
  refs: string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  const supabase = db();
  for (let i = 0; i < refs.length; i += 200) {
    const { data } = await supabase
      .from("calls")
      .select("external_ref")
      .eq("org_id", orgId)
      .eq("source", source)
      .in("external_ref", refs.slice(i, i + 200));
    for (const r of data ?? []) if (r.external_ref) out.add(r.external_ref);
  }
  return out;
}

/** One sync of a pull connection. Returns the calls that need transcription. */
export async function pollConnection(connectionId: string, now = new Date()) {
  const supabase = db();
  const { data: conn } = await supabase
    .from("phone_connections")
    .select("*")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn || conn.status === "paused")
    return { found: 0, audited: [] as string[] };

  try {
    const connector = connectorFor(conn);
    const result = await connector.poll(
      (conn.cursor ?? {}) as Record<string, string>,
      now,
      (refs) => knownRefs(conn.org_id, conn.kind, refs),
    );
    const { data: agents } = await supabase
      .from("agents")
      .select("id, display_name, external_id, platform_user_id, archived")
      .eq("org_id", conn.org_id);
    const audited: string[] = [];
    let created = 0;
    for (const c of result.calls) {
      const reg = await registerDiscovered(conn, c, agents ?? []);
      if (!reg.duplicate) created++;
      if (!reg.duplicate && reg.audited) audited.push(reg.id);
    }
    await supabase
      .from("phone_connections")
      .update({
        cursor: result.cursor as Json,
        status: "active",
        last_error: null,
        last_synced_at: now.toISOString(),
        last_success_at: now.toISOString(),
        calls_received: conn.calls_received + created,
      })
      .eq("id", conn.id);
    logger.info("connection.synced", {
      tenant_id: conn.org_id,
      connection_id: conn.id,
      kind: conn.kind,
      found: result.calls.length,
      created,
      audited: audited.length,
    });
    return { found: created, audited };
  } catch (err) {
    const message =
      err instanceof ConnectorError || err instanceof Error
        ? err.message
        : String(err);
    await supabase
      .from("phone_connections")
      .update({
        status: "error",
        last_error: message.slice(0, 500),
        last_synced_at: now.toISOString(),
      })
      .eq("id", conn.id);
    logger.warn("connection.sync_failed", {
      tenant_id: conn.org_id,
      connection_id: conn.id,
      err: message,
    });
    if (err instanceof ConnectorError)
      return { found: 0, audited: [] as string[], error: message };
    throw err;
  }
}

async function registerDiscovered(
  conn: {
    id: string;
    org_id: string;
    kind: "amazon_connect" | "genesys_cloud";
  },
  c: DiscoveredCall,
  agents: {
    id: string;
    display_name: string;
    external_id: string | null;
    platform_user_id: string | null;
    archived: boolean;
  }[],
) {
  return registerCall({
    orgId: conn.org_id,
    source: conn.kind,
    connectionId: conn.id,
    externalRef: c.externalRef,
    filename: c.filename,
    occurredAt: c.occurredAt,
    durationMs: c.durationMs,
    direction: c.direction,
    queue: c.queue,
    agentId: matchAgentByIdentity(agents, c.agentIdentities),
    sourceRef: c.sourceRef,
  });
}

export class AudioFetchError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
    this.name = "AudioFetchError";
  }
}

/**
 * Makes sure a connected call's audio is in Coops storage (downloads it from the recording
 * URL or the phone system). Returns false when the call is gone. Throws AudioFetchError.
 */
export async function ensureAudio(callId: string): Promise<boolean> {
  const supabase = db();
  const { data: call } = await supabase
    .from("calls")
    .select(
      "id, org_id, source, connection_id, storage_path, audio_deleted_at, original_filename, duration_ms, audio_channels, status",
    )
    .eq("id", callId)
    .maybeSingle();
  if (!call) return false;
  if (call.storage_path) {
    if (call.audio_channels == null && call.source === "api")
      await inspectStored(call);
    return true;
  }
  if (call.audio_deleted_at)
    throw new AudioFetchError(
      "The audio for this call has been deleted.",
      true,
    );
  if (call.source === "upload")
    throw new AudioFetchError("The audio file is missing.", true);

  const { data: ref } = await supabase
    .from("call_source_refs")
    .select("data")
    .eq("call_id", callId)
    .maybeSingle();
  const data = (ref?.data ?? {}) as Record<string, string>;

  let bytes: Buffer;
  let contentType: string | null = null;
  try {
    if (call.source === "api") {
      if (!data.recording_url)
        throw new AudioFetchError(
          "No recording was uploaded for this call.",
          true,
        );
      ({ bytes, contentType } = await safeDownload(data.recording_url, {
        maxBytes: MAX_BYTES,
      }));
    } else {
      const { data: conn } = await supabase
        .from("phone_connections")
        .select("org_id, kind, config, secret_ciphertext")
        .eq("id", call.connection_id ?? "")
        .maybeSingle();
      if (!conn)
        throw new AudioFetchError(
          "The phone-system connection for this call was removed.",
          true,
        );
      ({ bytes, contentType } = await connectorFor(conn).fetchAudio(data));
    }
  } catch (err) {
    if (err instanceof AudioFetchError) throw err;
    if (err instanceof UnsafeUrlError)
      throw new AudioFetchError(err.message, true);
    if (err instanceof ConnectorError)
      throw new AudioFetchError(err.message, err.permanent);
    const msg = err instanceof Error ? err.message : String(err);
    throw new AudioFetchError(
      `Couldn't download the recording: ${msg}`,
      /HTTP 4\d\d|larger than/.test(msg),
    );
  }
  if (bytes.length < 64)
    throw new AudioFetchError("The recording is empty.", true);

  const sha = createHash("sha256").update(bytes).digest("hex");
  const { data: dupe } = await supabase
    .from("calls")
    .select("id")
    .eq("org_id", call.org_id)
    .eq("file_sha256", sha)
    .neq("id", call.id)
    .maybeSingle();
  if (dupe)
    throw new AudioFetchError(
      "This recording is identical to another call already in Coops.",
      true,
    );

  const header = inspectAudioHeader(bytes.subarray(0, 65536), bytes.length);
  const path = `${call.org_id}/${call.id}/${storageFileName(call.original_filename)}`;
  const mime =
    audioMimeFor(call.original_filename) ??
    (contentType?.startsWith("audio/")
      ? contentType.split(";")[0]!
      : "audio/wav");
  const { error: upErr } = await supabase.storage
    .from(CALLS_BUCKET)
    .upload(path, bytes, { contentType: mime, upsert: true });
  if (upErr)
    throw new AudioFetchError(
      `Storing the recording failed: ${upErr.message}`,
      false,
    );
  await supabase
    .from("calls")
    .update({
      storage_path: path,
      file_sha256: sha,
      file_size: bytes.length,
      mime_type: mime,
      audio_channels: header.channels,
      duration_ms: call.duration_ms ?? header.durationMs,
    })
    .eq("id", call.id);
  return true;
}

/** Reads channels/duration of an audio file a client PUT straight into storage. */
async function inspectStored(call: {
  id: string;
  storage_path: string | null;
  duration_ms: number | null;
}) {
  if (!call.storage_path) return;
  const supabase = db();
  const { data: signed } = await supabase.storage
    .from(CALLS_BUCKET)
    .createSignedUrl(call.storage_path, 120);
  if (!signed) return;
  try {
    const res = await fetch(signed.signedUrl, {
      headers: { range: "bytes=0-65535" },
    });
    const total = Number(
      /\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1] ?? 0,
    );
    const info = inspectAudioHeader(
      new Uint8Array(await res.arrayBuffer()),
      total || undefined,
    );
    await supabase
      .from("calls")
      .update({
        audio_channels: info.channels,
        file_size: total || null,
        duration_ms: call.duration_ms ?? info.durationMs,
      })
      .eq("id", call.id);
  } catch (err) {
    logger.warn("call.inspect_failed", { call_id: call.id, err: String(err) });
  }
}

/** Not-audited calls past their 7-day window: delete stored audio, keep the row. */
export async function purgeNotSampledAudio(now = new Date()): Promise<number> {
  const supabase = db();
  const { data: calls } = await supabase
    .from("calls")
    .select("id, storage_path")
    .eq("status", "not_sampled")
    .lt("audio_expires_at", now.toISOString())
    .is("audio_deleted_at", null)
    .limit(1000);
  if (!calls?.length) return 0;
  const paths = calls
    .map((c) => c.storage_path)
    .filter((p): p is string => Boolean(p));
  for (let i = 0; i < paths.length; i += 100)
    await supabase.storage.from(CALLS_BUCKET).remove(paths.slice(i, i + 100));
  await supabase
    .from("calls")
    .update({ storage_path: null, audio_deleted_at: now.toISOString() })
    .in(
      "id",
      calls.map((c) => c.id),
    );
  return calls.length;
}
