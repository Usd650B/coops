import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";
import {
  getTranscriptionProvider,
  TranscriptionNotConfiguredError,
  type TranscriptionProvider,
} from "@/lib/providers/transcription";
import { TransientProviderError } from "@/lib/providers/transcription/assemblyai";
import {
  applySpeakerRoles,
  channelsLookDuplicated,
  countWords,
  guessSpeakerRoles,
} from "./segments";
import type { Json } from "@/lib/supabase/database.types";

/**
 * The transcription stage of the pipeline, as plain idempotent functions. The Inngest job
 * (and the local fallback runner) call these in order: submit, then check until done.
 * Runs with the service role: callers are background jobs, never user requests.
 */

export const CALLS_BUCKET = "calls";
/** How long the provider may take to fetch the audio. */
const AUDIO_URL_TTL_SECONDS = 12 * 60 * 60;

/** State carried between steps (serialisable, so Inngest can memoise it). */
export type Submission = {
  jobId: string;
  multichannel: boolean;
  warnings: string[];
};
export type CheckOutcome =
  | { state: "pending" }
  | { state: "done" }
  | { state: "failed" }
  | { state: "resubmitted"; submission: Submission };

function db() {
  return createAdminClient();
}

async function logRun(
  orgId: string,
  callId: string,
  stage: string,
  status: "succeeded" | "failed",
  error?: string,
) {
  const now = new Date().toISOString();
  const { error: e } = await db()
    .from("job_runs")
    .insert({
      org_id: orgId,
      call_id: callId,
      stage,
      status,
      error: error ?? null,
      started_at: now,
      finished_at: now,
    });
  if (e)
    logger.warn("job_runs.insert_failed", {
      call_id: callId,
      stage,
      err: e.message,
    });
}

export async function failCall(callId: string, reason: string) {
  const supabase = db();
  const { data } = await supabase
    .from("calls")
    .update({ status: "failed", failure_reason: reason.slice(0, 500) })
    .eq("id", callId)
    .select("org_id")
    .maybeSingle();
  logger.warn("call.failed", {
    call_id: callId,
    tenant_id: data?.org_id,
    stage: "transcribe",
    reason,
  });
  if (data) await logRun(data.org_id, callId, "transcribe", "failed", reason);
}

async function loadCall(callId: string) {
  const supabase = db();
  const { data: call } = await supabase
    .from("calls")
    .select(
      "id, org_id, status, storage_path, audio_channels, audio_deleted_at, transcription_job_id, duration_ms",
    )
    .eq("id", callId)
    .maybeSingle();
  if (!call) return null;
  const { data: org } = await supabase
    .from("organizations")
    .select("pii_redaction_enabled")
    .eq("id", call.org_id)
    .single();
  return { call, redactPii: org?.pii_redaction_enabled ?? false };
}

async function submitJob(
  provider: TranscriptionProvider,
  call: { id: string; org_id: string; storage_path: string },
  redactPii: boolean,
  multichannel: boolean,
): Promise<Submission> {
  const supabase = db();
  const [{ data: vocab }, { data: signed, error: signError }] =
    await Promise.all([
      supabase
        .from("custom_vocabulary")
        .select("term")
        .eq("org_id", call.org_id)
        .limit(500),
      supabase.storage
        .from(CALLS_BUCKET)
        .createSignedUrl(call.storage_path, AUDIO_URL_TTL_SECONDS),
    ]);
  if (signError || !signed)
    throw new TransientProviderError(
      `Could not sign the audio URL: ${signError?.message}`,
    );

  const { jobId, warnings } = await provider.submit({
    audioUrl: signed.signedUrl,
    multichannel,
    keyterms: (vocab ?? []).map((v) => v.term),
    redactPii,
  });
  await supabase
    .from("calls")
    .update({
      status: "transcribing",
      transcription_job_id: jobId,
      failure_reason: null,
    })
    .eq("id", call.id);
  logger.info("call.submitted", {
    call_id: call.id,
    tenant_id: call.org_id,
    stage: "transcribe",
    provider: provider.id,
    multichannel,
  });
  return { jobId, multichannel, warnings };
}

/**
 * Sends a queued call to the provider. Returns null when there is nothing to do (call gone,
 * already transcribed) or the call was failed for a permanent reason. Throws on transient
 * errors so the job retries.
 */
export async function startTranscription(
  callId: string,
): Promise<Submission | null> {
  const loaded = await loadCall(callId);
  if (!loaded) return null;
  const { call, redactPii } = loaded;
  if (call.status !== "queued") {
    logger.info("call.submit_skipped", {
      call_id: callId,
      tenant_id: call.org_id,
      status: call.status,
    });
    return null;
  }
  if (!call.storage_path || call.audio_deleted_at) {
    await failCall(callId, "The audio file is missing.");
    return null;
  }

  let provider: TranscriptionProvider;
  try {
    provider = getTranscriptionProvider();
  } catch (err) {
    if (err instanceof TranscriptionNotConfiguredError) {
      await failCall(
        callId,
        "Transcription isn't set up yet. An administrator needs to add the AssemblyAI API key.",
      );
      return null;
    }
    throw err;
  }

  try {
    return await submitJob(
      provider,
      { ...call, storage_path: call.storage_path },
      redactPii,
      (call.audio_channels ?? 1) >= 2,
    );
  } catch (err) {
    if (err instanceof TransientProviderError) throw err;
    await failCall(callId, err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** Polls the provider once and stores the transcript when it is ready. */
export async function checkTranscription(
  callId: string,
  submission: Submission,
): Promise<CheckOutcome> {
  const loaded = await loadCall(callId);
  if (!loaded) return { state: "failed" };
  const { call, redactPii } = loaded;
  if (
    call.status !== "transcribing" ||
    call.transcription_job_id !== submission.jobId
  ) {
    // Superseded (retried, deleted or already finished elsewhere).
    return { state: call.status === "transcribed" ? "done" : "failed" };
  }

  const provider = getTranscriptionProvider();
  const status = await provider.check(submission.jobId);
  if (status.state === "pending") return { state: "pending" };
  if (status.state === "failed") {
    await failCall(callId, status.error);
    return { state: "failed" };
  }

  const result = status.result;
  if (
    submission.multichannel &&
    channelsLookDuplicated(result.segments) &&
    call.storage_path
  ) {
    const again = await submitJob(
      provider,
      { ...call, storage_path: call.storage_path },
      redactPii,
      false,
    );
    again.warnings.unshift(
      "Both channels of this recording carry the same audio, so speakers were detected by voice instead.",
    );
    return {
      state: "resubmitted",
      submission: {
        ...again,
        warnings: [...submission.warnings, ...again.warnings],
      },
    };
  }

  if (result.segments.length === 0) {
    await failCall(callId, "No speech was found in this recording.");
    return { state: "failed" };
  }

  const roles = guessSpeakerRoles(result.segments);
  const segments = applySpeakerRoles(result.segments, roles);
  const supabase = db();
  const { error } = await supabase.from("transcripts").upsert(
    {
      call_id: callId,
      org_id: call.org_id,
      provider: provider.id,
      provider_job_id: submission.jobId,
      model: result.model,
      language_code: result.languageCode,
      text: result.text,
      segments: segments as unknown as Json,
      speaker_roles: roles as unknown as Json,
      words_count: countWords(result.text),
      redacted: result.redacted,
      warnings: [...submission.warnings, ...result.warnings],
      raw: result.raw as Json,
    },
    { onConflict: "call_id" },
  );
  if (error) throw new Error(`Saving the transcript failed: ${error.message}`);

  await supabase
    .from("calls")
    .update({
      status: "transcribed",
      billable: true, // only audited calls are transcribed
      transcribed_at: new Date().toISOString(),
      languages: result.languageCode ? [result.languageCode] : [],
      duration_ms: call.duration_ms ?? result.durationMs,
      failure_reason: null,
    })
    .eq("id", callId);
  await logRun(call.org_id, callId, "transcribe", "succeeded");
  logger.info("call.transcribed", {
    call_id: callId,
    tenant_id: call.org_id,
    stage: "transcribe",
    segments: segments.length,
  });
  return { state: "done" };
}

/** Delay before poll number `attempt` (0-based): quick at first, then once a minute. */
export function pollDelaySeconds(attempt: number): number {
  return [10, 15, 20, 30, 45][attempt] ?? 60;
}

/** ~3 hours of polling: AssemblyAI handles files up to 10 hours, typically in minutes. */
export const MAX_POLLS = 185;

/** Deletes stored audio past each org's retention period. Transcripts are kept. */
export async function purgeExpiredAudio(now = new Date()): Promise<number> {
  const supabase = db();
  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, retention_days_audio")
    .not("retention_days_audio", "is", null);
  let purged = 0;
  for (const org of orgs ?? []) {
    const cutoff = new Date(
      now.getTime() - org.retention_days_audio! * 86_400_000,
    ).toISOString();
    const { data: calls } = await supabase
      .from("calls")
      .select("id, storage_path")
      .eq("org_id", org.id)
      .lt("created_at", cutoff)
      .not("storage_path", "is", null)
      .is("audio_deleted_at", null)
      .limit(1000);
    for (let i = 0; i < (calls?.length ?? 0); i += 100) {
      const chunk = calls!.slice(i, i + 100);
      const { error } = await supabase.storage
        .from(CALLS_BUCKET)
        .remove(chunk.map((c) => c.storage_path!));
      if (error) {
        logger.error("retention.remove_failed", {
          tenant_id: org.id,
          err: error.message,
        });
        continue;
      }
      await supabase
        .from("calls")
        .update({ storage_path: null, audio_deleted_at: now.toISOString() })
        .in(
          "id",
          chunk.map((c) => c.id),
        );
      purged += chunk.length;
    }
    if (calls?.length)
      logger.info("retention.purged", {
        tenant_id: org.id,
        count: calls.length,
      });
  }
  return purged;
}

/** Removes call rows whose upload never completed (the browser closed mid-upload). */
export async function cleanupAbandonedUploads(
  now = new Date(),
): Promise<number> {
  const supabase = db();
  const cutoff = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const { data: stale } = await supabase
    .from("calls")
    .select("id, storage_path")
    .eq("status", "uploading")
    .lt("created_at", cutoff)
    .limit(1000);
  if (!stale?.length) return 0;
  const paths = stale
    .map((c) => c.storage_path)
    .filter((p): p is string => Boolean(p));
  if (paths.length) await supabase.storage.from(CALLS_BUCKET).remove(paths);
  await supabase
    .from("calls")
    .delete()
    .in(
      "id",
      stale.map((c) => c.id),
    );
  return stale.length;
}
