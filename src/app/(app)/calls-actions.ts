"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  audioMimeFor,
  MAX_FILE_BYTES,
  matchAgent,
  parseFilenameMeta,
  storageFileName,
  utcOffsetMinutesFor,
} from "@/lib/calls/files";
import { CALLS_BUCKET } from "@/lib/calls/pipeline";
import {
  applySpeakerRoles,
  swapSpeakerRoles,
  type SpeakerRoles,
} from "@/lib/calls/segments";
import { enqueueGrading, enqueueTranscription } from "@/lib/jobs/enqueue";
import { decideAudit } from "@/lib/calls/ingest";
import type { Json } from "@/lib/supabase/database.types";
import type { Segment } from "@/lib/providers/transcription/types";

/**
 * Call upload & management. Authorisation: membership + role from the user's own session,
 * then RLS on every user-client query. The service role is used only for what users may not
 * do directly (storage paths, status changes, signed URLs), after those checks pass.
 */

async function requireOrgPermission(orgId: string, permission: Permission) {
  const user = await requireUser();
  const membership = (await getMemberships()).find(
    (m) => m.organization.id === orgId,
  );
  if (!membership || !can(membership.role, permission))
    throw new Error("You don't have permission to do that.");
  return { user, membership, org: membership.organization };
}

const uuid = z.string().uuid();

// ---------------------------------------------------------------------------
// Upload: prepare (rows + signed upload URLs) → browser uploads → complete (queue)
// ---------------------------------------------------------------------------
const prepareSchema = z.object({
  orgId: uuid,
  batchId: uuid.nullable(),
  files: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        name: z.string().min(1).max(255),
        size: z.number().int().positive(),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        channels: z.number().int().min(1).max(8).nullable(),
        durationMs: z.number().int().min(0).nullable(),
      }),
    )
    .min(1)
    .max(50),
});

export type PreparedFile =
  | {
      key: string;
      status: "upload";
      callId: string;
      signedUrl: string;
      contentType: string;
    }
  | { key: string; status: "duplicate"; callId: string }
  | { key: string; status: "rejected"; reason: string };

export async function prepareUpload(
  input: z.infer<typeof prepareSchema>,
): Promise<
  | { ok: true; batchId: string; files: PreparedFile[] }
  | { ok: false; message: string }
> {
  const parsed = prepareSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: "Some files couldn't be read. Try again." };
  const { orgId, files } = parsed.data;
  let ctx;
  try {
    ctx = await requireOrgPermission(orgId, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const { user, org } = ctx;
  const supabase = await createClient();
  const admin = createAdminClient();

  let batchId = parsed.data.batchId;
  if (!batchId) {
    const { data: batch, error } = await supabase
      .from("upload_batches")
      .insert({ org_id: orgId, source: "web", created_by: user.id })
      .select("id")
      .single();
    if (error || !batch)
      return { ok: false, message: "Couldn't start the upload." };
    batchId = batch.id;
  }

  const hashes = [...new Set(files.map((f) => f.sha256))];
  const [{ data: existing }, { data: agents }] = await Promise.all([
    supabase
      .from("calls")
      .select("id, file_sha256, status, storage_path")
      .eq("org_id", orgId)
      .in("file_sha256", hashes),
    supabase
      .from("agents")
      .select("id, external_id, filename_pattern, archived")
      .eq("org_id", orgId),
  ]);
  const byHash = new Map((existing ?? []).map((c) => [c.file_sha256, c]));
  const offset = utcOffsetMinutesFor(org.country);
  const seenInRequest = new Set<string>();
  const out: PreparedFile[] = [];

  for (const f of files) {
    const contentType = audioMimeFor(f.name);
    if (!contentType) {
      out.push({
        key: f.key,
        status: "rejected",
        reason: "Not an audio file we can read.",
      });
      continue;
    }
    if (f.size > MAX_FILE_BYTES) {
      out.push({
        key: f.key,
        status: "rejected",
        reason: "Larger than 200 MB.",
      });
      continue;
    }
    if (seenInRequest.has(f.sha256)) {
      out.push({
        key: f.key,
        status: "rejected",
        reason: "Same recording appears twice in this upload.",
      });
      continue;
    }
    seenInRequest.add(f.sha256);

    let callId: string;
    let path: string;
    const prior = byHash.get(f.sha256);
    if (prior && prior.status !== "uploading") {
      out.push({ key: f.key, status: "duplicate", callId: prior.id });
      continue;
    }
    if (prior) {
      // An earlier upload of this file never finished: reuse its row.
      callId = prior.id;
      path =
        prior.storage_path ?? `${orgId}/${prior.id}/${storageFileName(f.name)}`;
    } else {
      const meta = parseFilenameMeta(f.name, offset);
      const { data: row, error } = await supabase
        .from("calls")
        .insert({
          org_id: orgId,
          batch_id: batchId,
          agent_id: matchAgent(f.name, agents ?? []),
          channel: "voice",
          direction: meta.direction,
          occurred_at: meta.occurredAt,
          original_filename: f.name.split(/[\\/]/).pop()!.slice(0, 255),
          file_sha256: f.sha256,
          file_size: f.size,
          mime_type: contentType,
          audio_channels: f.channels,
          uploaded_by: user.id,
        })
        .select("id")
        .single();
      if (error?.code === "23505") {
        // Uploaded by someone else a moment ago.
        const { data: dup } = await supabase
          .from("calls")
          .select("id")
          .eq("org_id", orgId)
          .eq("file_sha256", f.sha256)
          .maybeSingle();
        if (dup) out.push({ key: f.key, status: "duplicate", callId: dup.id });
        else
          out.push({
            key: f.key,
            status: "rejected",
            reason: "Already uploaded.",
          });
        continue;
      }
      if (error || !row) {
        logger.error("calls.prepare_insert_failed", {
          tenant_id: orgId,
          err: error?.message,
        });
        out.push({
          key: f.key,
          status: "rejected",
          reason: "Couldn't register this file.",
        });
        continue;
      }
      callId = row.id;
      path = `${orgId}/${callId}/${storageFileName(f.name)}`;
    }

    const [{ error: pathError }, { data: signed, error: signError }] =
      await Promise.all([
        admin
          .from("calls")
          .update({ storage_path: path, duration_ms: f.durationMs })
          .eq("id", callId),
        admin.storage
          .from(CALLS_BUCKET)
          .createSignedUploadUrl(path, { upsert: true }),
      ]);
    if (pathError || signError || !signed) {
      logger.error("calls.prepare_sign_failed", {
        tenant_id: orgId,
        call_id: callId,
        err: signError?.message ?? pathError?.message,
      });
      out.push({
        key: f.key,
        status: "rejected",
        reason: "Couldn't prepare storage for this file.",
      });
      continue;
    }
    out.push({
      key: f.key,
      status: "upload",
      callId,
      signedUrl: signed.signedUrl,
      contentType,
    });
  }

  return { ok: true, batchId, files: out };
}

const completeSchema = z.object({
  orgId: uuid,
  batchId: uuid,
  callIds: z.array(uuid).min(1).max(50),
});

/** Confirms files reached storage and queues them for transcription. */
export async function completeUpload(
  input: z.infer<typeof completeSchema>,
): Promise<
  | { ok: true; queued: string[]; missing: string[] }
  | { ok: false; message: string }
> {
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const { orgId, batchId, callIds } = parsed.data;
  let ctx;
  try {
    ctx = await requireOrgPermission(orgId, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const supabase = await createClient();
  const admin = createAdminClient();
  const { data: rows } = await supabase
    .from("calls")
    .select("id, storage_path")
    .eq("org_id", orgId)
    .eq("status", "uploading")
    .in("id", callIds);

  const checks = await Promise.all(
    (rows ?? []).map(async (r) => {
      if (!r.storage_path?.startsWith(`${orgId}/${r.id}/`))
        return { id: r.id, ok: false };
      const { data } = await admin.storage
        .from(CALLS_BUCKET)
        .exists(r.storage_path);
      return { id: r.id, ok: Boolean(data) };
    }),
  );
  const queued = checks.filter((c) => c.ok).map((c) => c.id);
  const missing = callIds.filter((id) => !queued.includes(id));

  if (queued.length) {
    const { error } = await admin
      .from("calls")
      .update({ status: "queued" })
      .in("id", queued)
      .eq("status", "uploading");
    if (error)
      return { ok: false, message: "Couldn't queue the uploaded calls." };
    const { count } = await supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId);
    await admin
      .from("upload_batches")
      .update({ file_count: count ?? queued.length })
      .eq("id", batchId);
    // Uploads are audited unless the org applies its audit limits to uploads too.
    const audited: string[] = [];
    for (const id of queued) {
      try {
        if ((await decideAudit(id)).audited) audited.push(id);
      } catch (err) {
        logger.error("calls.audit_decision_failed", {
          tenant_id: orgId,
          call_id: id,
          err: String(err),
        });
        audited.push(id);
      }
    }
    try {
      await enqueueTranscription(
        audited.map((id) => ({ id, orgId })),
        "upload",
      );
    } catch (err) {
      logger.error("calls.enqueue_failed", {
        tenant_id: orgId,
        err: String(err),
      });
      return {
        ok: false,
        message:
          "Files are stored, but transcription couldn't be started. Retry from the Calls page.",
      };
    }
    await audit({
      action: "calls.uploaded",
      actorId: ctx.user.id,
      orgId,
      entityType: "upload_batch",
      entityId: batchId,
      metadata: { count: queued.length },
    });
  }
  revalidatePath(`/app/${ctx.org.slug}/calls`);
  return { ok: true, queued, missing };
}

// ---------------------------------------------------------------------------
// Call actions
// ---------------------------------------------------------------------------
async function loadCallForAction(callId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("calls")
    .select(
      "id, org_id, status, storage_path, audio_deleted_at, source, audio_expires_at, original_filename",
    )
    .eq("id", callId)
    .maybeSingle();
  return data;
}

type ActionResult =
  { ok: true; message?: string } | { ok: false; message: string };

export async function retryCall(callId: string): Promise<ActionResult> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  if (call.status !== "failed")
    return { ok: false, message: "Only failed calls can be retried." };
  // Connected calls without stored audio fetch it again from the phone system.
  if ((!call.storage_path && call.source === "upload") || call.audio_deleted_at)
    return { ok: false, message: "The audio for this call has been deleted." };
  const admin = createAdminClient();
  await admin
    .from("calls")
    .update({
      status: "queued",
      failure_reason: null,
      transcription_job_id: null,
    })
    .eq("id", callId)
    .eq("status", "failed");
  try {
    await enqueueTranscription([{ id: callId, orgId: call.org_id }], "retry");
  } catch {
    await admin
      .from("calls")
      .update({
        status: "failed",
        failure_reason: "Couldn't start transcription. Try again.",
      })
      .eq("id", callId);
    return { ok: false, message: "Couldn't start transcription. Try again." };
  }
  await audit({
    action: "call.retried",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  return { ok: true, message: "Transcription restarted." };
}

/** Pulls a call that wasn't picked by the audit limits into auditing (within 7 days). */
export async function auditCallNow(callId: string): Promise<ActionResult> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  if (call.status !== "not_sampled")
    return { ok: false, message: "This call is already being audited." };
  if (
    call.audio_deleted_at ||
    (call.audio_expires_at && Date.parse(call.audio_expires_at) < Date.now())
  )
    return {
      ok: false,
      message: "This call's audio was only kept for 7 days and is gone.",
    };
  const admin = createAdminClient();
  const { data: block } = await admin.rpc("billing_allows_audit", {
    p_org: call.org_id,
    p_exclude_call: callId,
  });
  if (block)
    return {
      ok: false,
      message:
        block === "pilot_used"
          ? "Your free pilot calls are used up. An owner can set up billing to audit more calls."
          : "Auditing is paused until the overdue invoice is paid.",
    };
  const { data: updated } = await admin
    .from("calls")
    .update({
      status: "queued",
      audited: true,
      audit_reason: "manual",
      audio_expires_at: null,
      failure_reason: null,
    })
    .eq("id", callId)
    .eq("status", "not_sampled")
    .select("id");
  if (!updated?.length)
    return { ok: false, message: "This call is already being audited." };
  try {
    await enqueueTranscription([{ id: callId, orgId: call.org_id }], "retry");
  } catch {
    await admin
      .from("calls")
      .update({
        status: "failed",
        failure_reason: "Couldn't start transcription. Try again.",
      })
      .eq("id", callId);
    return { ok: false, message: "Couldn't start transcription. Try again." };
  }
  await audit({
    action: "call.audit_requested",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  return { ok: true, message: "Added to auditing. Transcription has started." };
}

/** Grade (or re-grade) a transcribed call with the scorecard that applies to it. */
export async function gradeCallNow(callId: string): Promise<ActionResult> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "reviews.score");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  if (!["transcribed", "scored", "needs_review"].includes(call.status))
    return {
      ok: false,
      message:
        call.status === "grading"
          ? "This call is being graded now."
          : "Only transcribed calls can be graded.",
    };
  const admin = createAdminClient();
  const { data: card } = await admin
    .from("scorecards")
    .select("id")
    .eq("org_id", call.org_id)
    .eq("archived", false)
    .not("current_version_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (!card)
    return {
      ok: false,
      message: "Add a scorecard on the QA scorecards page first.",
    };
  await admin
    .from("calls")
    .update({ status: "grading", grading_error: null })
    .eq("id", callId);
  try {
    await enqueueGrading([{ id: callId, orgId: call.org_id }]);
  } catch {
    await admin
      .from("calls")
      .update({
        status: "transcribed",
        grading_error: "Couldn't start grading. Try again.",
      })
      .eq("id", callId);
    return { ok: false, message: "Couldn't start grading. Try again." };
  }
  await audit({
    action: "call.grade_requested",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  return { ok: true, message: "Grading started. This takes about a minute." };
}

const auditCallsSchema = z.object({
  orgId: uuid,
  callIds: z.array(uuid).min(1).max(200),
});

/**
 * "Audit" on the preparation page: start AI scoring for prepared calls. Calls still being
 * prepared, or already audited, are skipped and counted.
 */
export async function auditCalls(input: {
  orgId: string;
  callIds: string[];
}): Promise<
  | { ok: true; started: number; skipped: number; message: string }
  | { ok: false; message: string }
> {
  const parsed = auditCallsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose calls to audit." };
  const { orgId, callIds } = parsed.data;
  let ctx;
  try {
    ctx = await requireOrgPermission(orgId, "reviews.score");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const admin = createAdminClient();
  const { data: card } = await admin
    .from("scorecards")
    .select("id")
    .eq("org_id", orgId)
    .eq("archived", false)
    .not("current_version_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (!card)
    return {
      ok: false,
      message: "Add a scorecard on the QA scorecards page first.",
    };

  const { data: rows } = await admin
    .from("calls")
    .select("id, status")
    .eq("org_id", orgId)
    .in("id", callIds);
  const ready = (rows ?? []).filter((r) => r.status === "transcribed");
  if (!ready.length)
    return {
      ok: false,
      message: "None of these calls is prepared and waiting to be audited.",
    };
  const ids = ready.map((r) => r.id);
  await admin
    .from("calls")
    .update({ status: "grading", grading_error: null })
    .in("id", ids)
    .eq("status", "transcribed");
  try {
    await enqueueGrading(ids.map((id) => ({ id, orgId })));
  } catch {
    await admin
      .from("calls")
      .update({
        status: "transcribed",
        grading_error: "Couldn't start the audit. Try again.",
      })
      .in("id", ids);
    return { ok: false, message: "Couldn't start the audit. Try again." };
  }
  await audit({
    action: "call.audit_requested",
    actorId: ctx.user.id,
    orgId,
    entityType: "call",
    metadata: { calls: ids.length, call_ids: ids },
  });
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  const skipped = callIds.length - ids.length;
  return {
    ok: true,
    started: ids.length,
    skipped,
    message: `Auditing ${ids.length} call${ids.length === 1 ? "" : "s"}. This takes about a minute each.`,
  };
}

export async function deleteCall(callId: string): Promise<ActionResult> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "org.manage");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("calls").delete().eq("id", callId);
  if (error) return { ok: false, message: "Couldn't delete the call." };
  if (call.storage_path?.startsWith(`${call.org_id}/${call.id}/`)) {
    await createAdminClient()
      .storage.from(CALLS_BUCKET)
      .remove([call.storage_path]);
  }
  await audit({
    action: "call.deleted",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  return { ok: true, message: "Call, recording and results deleted." };
}

export async function setCallAgent(
  callId: string,
  agentId: string | null,
): Promise<ActionResult> {
  if (
    !uuid.safeParse(callId).success ||
    (agentId && !uuid.safeParse(agentId).success)
  )
    return { ok: false, message: "Invalid input." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const supabase = await createClient();
  if (agentId) {
    const { data: agent } = await supabase
      .from("agents")
      .select("id")
      .eq("id", agentId)
      .eq("org_id", call.org_id)
      .maybeSingle();
    if (!agent) return { ok: false, message: "Agent not found." };
  }
  const { error } = await supabase
    .from("calls")
    .update({ agent_id: agentId })
    .eq("id", callId);
  if (error) return { ok: false, message: "Couldn't change the agent." };
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  return { ok: true, message: "Agent updated." };
}

// ---------------------------------------------------------------------------
// Bulk actions from the All calls table (at most one page of calls at a time)
// ---------------------------------------------------------------------------
const bulkSchema = z.object({
  orgId: uuid,
  callIds: z.array(uuid).min(1).max(200),
});

const plural = (n: number, word = "call") =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

/** Puts the chosen calls under one agent, or under no agent with null. Their scores move with them. */
export async function setCallsAgent(input: {
  orgId: string;
  callIds: string[];
  agentId: string | null;
}): Promise<ActionResult> {
  const parsed = bulkSchema
    .extend({ agentId: uuid.nullable() })
    .safeParse(input);
  if (!parsed.success)
    return { ok: false, message: "Choose the calls and an agent." };
  const { orgId, agentId } = parsed.data;
  const callIds = [...new Set(parsed.data.callIds)];
  let ctx;
  try {
    ctx = await requireOrgPermission(orgId, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const supabase = await createClient();
  let agentName: string | null = null;
  if (agentId) {
    const { data: agent } = await supabase
      .from("agents")
      .select("id, display_name")
      .eq("id", agentId)
      .eq("org_id", orgId)
      .maybeSingle();
    if (!agent) return { ok: false, message: "Agent not found." };
    agentName = agent.display_name;
  }
  const { data, error } = await supabase
    .from("calls")
    .update({ agent_id: agentId })
    .eq("org_id", orgId)
    .in("id", callIds)
    .select("id");
  if (error) return { ok: false, message: "Couldn't change the agent." };
  const changed = data?.length ?? 0;
  await audit({
    action: "call.agent_changed",
    actorId: ctx.user.id,
    orgId,
    entityType: "call",
    metadata: { calls: changed, agent_id: agentId, call_ids: callIds },
  });
  revalidatePath(`/app/${ctx.org.slug}`, "layout");
  return {
    ok: true,
    message: agentName
      ? `${plural(changed)} assigned to ${agentName}.`
      : `${plural(changed)} no longer assigned to an agent.`,
  };
}

/** Starts failed calls again. Calls that didn't fail, or whose audio is gone, are skipped. */
export async function retryCalls(input: {
  orgId: string;
  callIds: string[];
}): Promise<ActionResult> {
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose calls to retry." };
  const { orgId, callIds } = parsed.data;
  let ctx;
  try {
    ctx = await requireOrgPermission(orgId, "calls.upload");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("calls")
    .select("id, status, storage_path, source, audio_deleted_at")
    .eq("org_id", orgId)
    .in("id", callIds);
  const retryable = (rows ?? []).filter(
    (c) =>
      c.status === "failed" &&
      !c.audio_deleted_at &&
      !(c.source === "upload" && !c.storage_path),
  );
  if (!retryable.length)
    return {
      ok: false,
      message: "Only failed calls whose audio is still kept can be retried.",
    };
  const admin = createAdminClient();
  const { data: queued } = await admin
    .from("calls")
    .update({
      status: "queued",
      failure_reason: null,
      transcription_job_id: null,
    })
    .eq("org_id", orgId)
    .in(
      "id",
      retryable.map((c) => c.id),
    )
    .eq("status", "failed")
    .select("id");
  const ids = (queued ?? []).map((c) => c.id);
  if (!ids.length)
    return { ok: false, message: "These calls are already being retried." };
  try {
    await enqueueTranscription(
      ids.map((id) => ({ id, orgId })),
      "retry",
    );
  } catch {
    await admin
      .from("calls")
      .update({
        status: "failed",
        failure_reason: "Couldn't start transcription. Try again.",
      })
      .in("id", ids);
    return { ok: false, message: "Couldn't restart the calls. Try again." };
  }
  await audit({
    action: "call.retried",
    actorId: ctx.user.id,
    orgId,
    entityType: "call",
    metadata: { calls: ids.length, call_ids: ids },
  });
  revalidatePath(`/app/${ctx.org.slug}/calls`, "layout");
  const skipped = callIds.length - ids.length;
  return {
    ok: true,
    message:
      `Restarted ${plural(ids.length)}.` +
      (skipped
        ? ` ${plural(skipped)} skipped: not failed, or the audio is gone.`
        : ""),
  };
}

/** Deletes calls with their recordings and results. Owners and admins only. */
export async function deleteCalls(input: {
  orgId: string;
  callIds: string[];
}): Promise<ActionResult> {
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose calls to delete." };
  const { orgId, callIds } = parsed.data;
  let ctx;
  try {
    ctx = await requireOrgPermission(orgId, "org.manage");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const supabase = await createClient();
  const { data: gone, error } = await supabase
    .from("calls")
    .delete()
    .eq("org_id", orgId)
    .in("id", callIds)
    .select("id, storage_path");
  if (error) return { ok: false, message: "Couldn't delete the calls." };
  const paths = (gone ?? []).flatMap((c) =>
    c.storage_path?.startsWith(`${orgId}/${c.id}/`) ? [c.storage_path] : [],
  );
  if (paths.length)
    await createAdminClient().storage.from(CALLS_BUCKET).remove(paths);
  const ids = (gone ?? []).map((c) => c.id);
  await audit({
    action: "call.deleted",
    actorId: ctx.user.id,
    orgId,
    entityType: "call",
    metadata: { calls: ids.length, call_ids: ids },
  });
  revalidatePath(`/app/${ctx.org.slug}`, "layout");
  return {
    ok: true,
    message: `${plural(ids.length)} deleted, with ${ids.length === 1 ? "its recording and results" : "their recordings and results"}.`,
  };
}

/** The speaker guess was wrong: swap agent and customer on the transcript. */
export async function swapCallSpeakers(callId: string): Promise<ActionResult> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "reviews.score");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  // Transcripts are readable only by the service role.
  const { data: t } = await createAdminClient()
    .from("transcripts")
    .select("id, segments, speaker_roles")
    .eq("call_id", callId)
    .maybeSingle();
  if (!t) return { ok: false, message: "No transcript yet." };
  const roles = swapSpeakerRoles(t.speaker_roles as SpeakerRoles);
  const segments = applySpeakerRoles(t.segments as unknown as Segment[], roles);
  const { error } = await createAdminClient()
    .from("transcripts")
    .update({
      speaker_roles: roles as unknown as Json,
      segments: segments as unknown as Json,
    })
    .eq("id", t.id);
  if (error) return { ok: false, message: "Couldn't swap speakers." };
  await audit({
    action: "transcript.speakers_swapped",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calls/${callId}`);
  return { ok: true, message: "Agent and customer swapped." };
}

/** Short-lived URL for the call player. Access is checked through RLS on the call row. */
export async function getCallAudioUrl(
  callId: string,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const user = await requireUser();
  const call = await loadCallForAction(callId);
  if (!call?.storage_path || call.audio_deleted_at)
    return { ok: false, message: "Audio isn't available for this call." };
  if (!call.storage_path.startsWith(`${call.org_id}/${call.id}/`))
    return { ok: false, message: "Audio isn't available." };
  const { data, error } = await createAdminClient()
    .storage.from(CALLS_BUCKET)
    .createSignedUrl(call.storage_path, 60 * 30);
  if (error || !data) return { ok: false, message: "Couldn't load the audio." };
  await audit({
    action: "call.audio_played",
    actorId: user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  return { ok: true, url: data.signedUrl };
}

/** A file name safe for a download header: the original name, else the call id. */
function downloadName(original: string | null, callId: string): string {
  const cleaned = (original ?? "")
    .replace(/[^\w.\- ]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || `call-${callId.slice(0, 8)}`;
}

/**
 * A short-lived link that downloads the recording, for people allowed to export call data.
 * Every download is logged.
 */
export async function getCallAudioDownload(
  callId: string,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid call." };
  const call = await loadCallForAction(callId);
  if (!call) return { ok: false, message: "Call not found." };
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "exports.create");
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  if (!call.storage_path || call.audio_deleted_at)
    return { ok: false, message: "Audio isn't available for this call." };
  if (!call.storage_path.startsWith(`${call.org_id}/${call.id}/`))
    return { ok: false, message: "Audio isn't available." };
  const { data, error } = await createAdminClient()
    .storage.from(CALLS_BUCKET)
    .createSignedUrl(call.storage_path, 60 * 5, {
      download: downloadName(call.original_filename, call.id),
    });
  if (error || !data)
    return { ok: false, message: "Couldn't prepare the download." };
  await audit({
    action: "call.audio_downloaded",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
  return { ok: true, url: data.signedUrl };
}

/** Records that someone printed or saved a call's audit report. */
export async function logReportExport(callId: string): Promise<void> {
  if (!uuid.safeParse(callId).success) return;
  const call = await loadCallForAction(callId);
  if (!call) return;
  let ctx;
  try {
    ctx = await requireOrgPermission(call.org_id, "exports.create");
  } catch {
    return;
  }
  await audit({
    action: "call.report_exported",
    actorId: ctx.user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
  });
}
