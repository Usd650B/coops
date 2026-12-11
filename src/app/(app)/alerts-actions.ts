"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";

type Result = { ok: true } | { ok: false; message: string };

/** Acknowledge or resolve an alert. Reviewers (owner, admin, QA lead, supervisor) only. */
export async function setAlertStatus(
  alertId: string,
  status: "acknowledged" | "resolved" | "open",
): Promise<Result> {
  if (!z.string().uuid().safeParse(alertId).success)
    return { ok: false, message: "Alert not found." };
  if (!["acknowledged", "resolved", "open"].includes(status))
    return { ok: false, message: "Unknown status." };
  const user = await requireUser();
  const admin = createAdminClient();
  const { data: alert } = await admin
    .from("alerts")
    .select("id, org_id")
    .eq("id", alertId)
    .maybeSingle();
  if (!alert) return { ok: false, message: "Alert not found." };
  const m = (await getMemberships()).find(
    (x) => x.organization.id === alert.org_id,
  );
  if (!m || !can(m.role, "reviews.score"))
    return { ok: false, message: "You don't have permission to do that." };
  const resolved = status === "resolved";
  const { error } = await admin
    .from("alerts")
    .update({
      status,
      resolved_by: resolved ? user.id : null,
      resolved_at: resolved ? new Date().toISOString() : null,
    })
    .eq("id", alertId);
  if (error) return { ok: false, message: "Couldn't update the alert." };
  await audit({
    action: `alert.${status}`,
    actorId: user.id,
    orgId: alert.org_id,
    entityType: "alert",
    entityId: alertId,
  });
  revalidatePath(`/app/${m.organization.slug}/alerts`);
  return { ok: true };
}

export type AlertPreview = {
  id: string;
  callId: string;
  title: string;
  severity: "high" | "medium" | "low";
  startMs: number | null;
  createdAt: string;
};

/**
 * The newest open alerts in an organization, for the notifications menu. Read with the user's
 * own session, so row-level security decides what they may see.
 */
export async function listOpenAlerts(orgId: string): Promise<AlertPreview[]> {
  if (!z.string().uuid().safeParse(orgId).success) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("alerts")
    .select("id, call_id, title, severity, start_ms, created_at")
    .eq("org_id", orgId)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(8);
  return (data ?? []).map((a) => ({
    id: a.id,
    callId: a.call_id,
    title: a.title,
    severity: a.severity,
    startMs: a.start_ms,
    createdAt: a.created_at,
  }));
}
