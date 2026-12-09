import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, authenticate } from "@/lib/api/auth";
import {
  createCallSchema,
  filenameForUrl,
  zodMessage,
} from "@/lib/api/calls-schema";
import { registerCall } from "@/lib/calls/ingest";
import { audioMimeFor, storageFileName } from "@/lib/calls/files";
import { CALLS_BUCKET } from "@/lib/calls/pipeline";
import {
  checkRecordingUrl,
  UnsafeUrlError,
} from "@/lib/security/safe-download";
import { matchAgentByIdentity } from "@/lib/connectors/types";
import { enqueueAudioFetch, enqueueTranscription } from "@/lib/jobs/enqueue";
import { publicEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/v1/calls — send a finished call to Coops.
 * Either give a recording_url Coops downloads (https, publicly reachable or pre-signed), or
 * ask for an upload URL and PUT the file there, then POST /api/v1/calls/{id}/complete.
 * The organization's audit limits decide whether the call is audited.
 */
export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return apiError(400, "invalid_json", "The request body must be JSON.");
  }
  const parsed = createCallSchema.safeParse(raw);
  if (!parsed.success)
    return apiError(422, "invalid_request", zodMessage(parsed.error));
  const body = parsed.data;

  if (body.recording_url) {
    try {
      checkRecordingUrl(body.recording_url);
    } catch (err) {
      if (err instanceof UnsafeUrlError)
        return apiError(422, "invalid_recording_url", err.message);
      throw err;
    }
  }

  const supabase = createAdminClient();
  let agentId: string | null = null;
  if (body.agent) {
    const { data: agents } = await supabase
      .from("agents")
      .select("id, display_name, external_id, platform_user_id, archived")
      .eq("org_id", auth.orgId);
    agentId = matchAgentByIdentity(agents ?? [], [body.agent]);
  }

  const filename =
    body.upload?.filename ??
    body.filename ??
    filenameForUrl(body.recording_url!, `${body.external_id ?? "call"}.wav`);

  let reg;
  try {
    reg = await registerCall({
      orgId: auth.orgId,
      source: "api",
      externalRef: body.external_id ?? null,
      filename,
      occurredAt: body.started_at ?? null,
      durationMs:
        body.duration_seconds != null
          ? Math.round(body.duration_seconds * 1000)
          : null,
      direction: body.direction ?? null,
      queue: body.queue || null,
      customerRef: body.customer_ref || null,
      agentId,
      sourceRef: body.recording_url
        ? { recording_url: body.recording_url }
        : {},
      initialStatus: body.upload ? "uploading" : "queued",
    });
  } catch (err) {
    logger.error("api.create_call_failed", {
      tenant_id: auth.orgId,
      err: String(err),
    });
    return apiError(500, "server_error", "Couldn't save the call. Try again.");
  }

  const response: Record<string, unknown> = {
    id: reg.id,
    status: reg.status,
    audited: reg.audited,
    audit_reason: reg.auditReason,
    duplicate: reg.duplicate,
    agent_matched: Boolean(agentId),
  };

  if (!reg.duplicate && body.recording_url) {
    if (reg.audited)
      await enqueueTranscription([{ id: reg.id, orgId: auth.orgId }], "upload");
    else await enqueueAudioFetch([{ id: reg.id, orgId: auth.orgId }]);
  }

  if (body.upload && (!reg.duplicate || reg.status === "uploading")) {
    const path = `${auth.orgId}/${reg.id}/${storageFileName(filename)}`;
    const [{ error: pathError }, { data: signed, error: signError }] =
      await Promise.all([
        supabase
          .from("calls")
          .update({ storage_path: path, file_size: body.upload.size })
          .eq("id", reg.id),
        supabase.storage
          .from(CALLS_BUCKET)
          .createSignedUploadUrl(path, { upsert: true }),
      ]);
    if (pathError || signError || !signed)
      return apiError(
        500,
        "server_error",
        "Couldn't prepare the upload. Try again.",
      );
    response.upload = {
      method: "PUT",
      url: signed.signedUrl,
      headers: {
        "content-type": audioMimeFor(filename) ?? "application/octet-stream",
        "x-upsert": "true",
        apikey: publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      },
      complete_url: `/api/v1/calls/${reg.id}/complete`,
    };
  }

  return NextResponse.json(response, { status: reg.duplicate ? 200 : 201 });
}
