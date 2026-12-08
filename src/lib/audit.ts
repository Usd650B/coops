import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestMeta } from "@/lib/auth/request-meta";
import { logger } from "@/lib/logger";
import type { Json } from "@/lib/supabase/database.types";

export type AuditInput = {
  action: string;
  actorId: string | null;
  orgId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, Json>;
};

/**
 * Append-only audit log. Writes with the service role (users cannot insert audit rows),
 * so callers must only log actions they have already authorised. Never throws.
 */
export async function audit(input: AuditInput) {
  try {
    const { ip, userAgent } = await requestMeta();
    const { error } = await createAdminClient()
      .from("audit_logs")
      .insert({
        action: input.action,
        actor_id: input.actorId,
        org_id: input.orgId ?? null,
        entity_type: input.entityType ?? null,
        entity_id: input.entityId ?? null,
        metadata: input.metadata ?? {},
        ip,
        user_agent: userAgent,
      });
    if (error) throw error;
  } catch (err) {
    logger.error("audit.write_failed", { action: input.action, err: String(err) });
  }
}
