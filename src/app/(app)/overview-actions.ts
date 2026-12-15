"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getMemberships } from "@/lib/auth/session";
import { loadCallAudit } from "@/lib/calls/call-audit";
import { VERDICT_LABELS } from "@/lib/calls/audit-view";
import { STATUS_LABELS } from "@/lib/compliance/findings";

/** What the Overview's quick inspector shows about one audited call. */
export type CallInspection = {
  id: string;
  name: string;
  agent: string | null;
  at: string;
  durationMs: number | null;
  languages: string[];
  hasAudio: boolean;
  score: number | null;
  earned: number | null;
  passed: boolean | null;
  autoFailed: boolean;
  complianceFailed: boolean;
  needsReview: boolean;
  summary: string | null;
  sentiment: string | null;
  criteria: {
    key: string;
    label: string;
    section: string;
    verdict: string;
    score: number;
    max: number;
    critical: boolean;
    reasoning: string | null;
  }[];
  findings: {
    id: string;
    rule: string;
    severity: string;
    status: string;
    failed: boolean;
  }[];
};

const input = z.object({
  orgSlug: z.string().min(1),
  callId: z.string().uuid(),
});

/**
 * One call's audit, slimmed for the Overview drawer. Membership is checked here and row-level
 * security limits what the loader can read, so an agent can only inspect their own calls.
 */
export async function inspectCall(
  orgSlug: string,
  callId: string,
): Promise<
  { ok: true; call: CallInspection } | { ok: false; message: string }
> {
  const parsed = input.safeParse({ orgSlug, callId });
  if (!parsed.success) return { ok: false, message: "Invalid call." };
  const membership = (await getMemberships()).find(
    (m) => m.organization.slug === parsed.data.orgSlug,
  );
  if (!membership) return { ok: false, message: "Call not found." };

  const supabase = await createClient();
  const audit = await loadCallAudit(
    supabase,
    membership.organization.id,
    parsed.data.callId,
    { readAuditLog: false },
  );
  if (!audit) return { ok: false, message: "Call not found." };

  const { call, evaluation } = audit;
  return {
    ok: true,
    call: {
      id: call.id,
      name: call.original_filename,
      agent: audit.agent?.name ?? null,
      at: call.call_at,
      durationMs: call.duration_ms,
      languages: call.languages ?? [],
      hasAudio: !!call.storage_path && !call.audio_deleted_at,
      score: evaluation ? Number(evaluation.score_pct) : null,
      earned:
        evaluation?.earned_pct != null ? Number(evaluation.earned_pct) : null,
      passed: evaluation?.passed ?? null,
      autoFailed: evaluation?.auto_failed ?? false,
      complianceFailed: evaluation?.compliance_failed ?? false,
      needsReview: call.status === "needs_review",
      summary: evaluation?.summary ?? null,
      sentiment: call.customer_sentiment,
      criteria: audit.criteria.map((c) => ({
        key: c.key,
        label: c.label,
        section: c.section,
        verdict: VERDICT_LABELS[c.verdict],
        score: c.score,
        max: c.max,
        critical: c.critical,
        reasoning: c.reasoning,
      })),
      findings: audit.findings.map((f) => {
        const status = f.reviewedStatus ?? f.status;
        return {
          id: f.id,
          rule: f.ruleTitle,
          severity: f.severity,
          status: STATUS_LABELS[status],
          failed: status === "fail",
        };
      }),
    },
  };
}
