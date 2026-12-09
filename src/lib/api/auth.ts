import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { apiKeyFromHeader, hashApiKey } from "@/lib/security/api-keys";

/** Authentication and error shape for the public API (/api/v1). */

export type ApiContext = { orgId: string; keyId: string };

export function apiError(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const API_RATE = { limit: 600, windowSeconds: 60 };

export async function authenticate(
  request: Request,
): Promise<ApiContext | NextResponse> {
  const key = apiKeyFromHeader(request.headers.get("authorization"));
  if (!key)
    return apiError(
      401,
      "unauthorized",
      "Send your API key as 'Authorization: Bearer coops_…'.",
    );
  const supabase = createAdminClient();
  const { data: row } = await supabase
    .from("api_keys")
    .select("id, org_id, scopes, revoked_at, last_used_at")
    .eq("key_hash", hashApiKey(key))
    .maybeSingle();
  if (!row || row.revoked_at)
    return apiError(401, "unauthorized", "This API key is not valid.");
  if (!row.scopes.includes("calls:write"))
    return apiError(403, "forbidden", "This API key can't send calls.");
  if (!(await checkRateLimit(`api:${row.id}`, API_RATE)))
    return apiError(
      429,
      "rate_limited",
      "Too many requests: up to 600 per minute per key.",
    );
  const last = row.last_used_at ? Date.parse(row.last_used_at) : 0;
  if (Date.now() - last > 60_000)
    await supabase
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", row.id);
  return { orgId: row.org_id, keyId: row.id };
}
