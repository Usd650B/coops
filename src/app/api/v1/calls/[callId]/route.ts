import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, authenticate } from "@/lib/api/auth";

export const dynamic = "force-dynamic";

/** GET /api/v1/calls/{id} — where a call is in processing. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ callId: string }> },
) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;
  const { callId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(callId))
    return apiError(404, "not_found", "No such call.");
  const { data: call } = await createAdminClient()
    .from("calls")
    .select(
      "id, external_ref, source, status, audited, audit_reason, failure_reason, duration_ms, languages, created_at, transcribed_at",
    )
    .eq("id", callId)
    .eq("org_id", auth.orgId)
    .maybeSingle();
  if (!call) return apiError(404, "not_found", "No such call.");
  return NextResponse.json({
    id: call.id,
    external_id: call.external_ref,
    source: call.source,
    status: call.status,
    audited: call.audited,
    audit_reason: call.audit_reason,
    failure_reason: call.failure_reason,
    duration_seconds:
      call.duration_ms != null ? Math.round(call.duration_ms / 1000) : null,
    language: call.languages[0] ?? null,
    created_at: call.created_at,
    transcribed_at: call.transcribed_at,
  });
}
