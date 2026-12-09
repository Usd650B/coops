import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, authenticate } from "@/lib/api/auth";
import { decideAudit } from "@/lib/calls/ingest";
import { CALLS_BUCKET } from "@/lib/calls/pipeline";
import { enqueueTranscription } from "@/lib/jobs/enqueue";

export const dynamic = "force-dynamic";

/** POST /api/v1/calls/{id}/complete — the file was PUT to the upload URL; process it. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ callId: string }> },
) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;
  const { callId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(callId))
    return apiError(404, "not_found", "No such call.");

  const supabase = createAdminClient();
  const { data: call } = await supabase
    .from("calls")
    .select("id, status, storage_path, audited, audit_reason")
    .eq("id", callId)
    .eq("org_id", auth.orgId)
    .eq("source", "api")
    .maybeSingle();
  if (!call) return apiError(404, "not_found", "No such call.");
  if (call.status !== "uploading")
    return NextResponse.json({
      id: call.id,
      status: call.status,
      audited: call.audited,
      audit_reason: call.audit_reason,
    });
  if (!call.storage_path)
    return apiError(
      409,
      "no_upload",
      "This call wasn't created with an upload.",
    );

  const { data: exists } = await supabase.storage
    .from(CALLS_BUCKET)
    .exists(call.storage_path);
  if (!exists)
    return apiError(
      409,
      "file_missing",
      "The file hasn't been uploaded yet. PUT it to the upload URL first.",
    );

  const decision = await decideAudit(call.id);
  if (decision.audited)
    await enqueueTranscription([{ id: call.id, orgId: auth.orgId }], "upload");
  return NextResponse.json({
    id: call.id,
    status: decision.audited ? "queued" : "not_sampled",
    audited: decision.audited,
    audit_reason: decision.reason,
  });
}
