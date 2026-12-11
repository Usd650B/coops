"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { carryFindings } from "@/lib/compliance/carry";
import {
  allCriteria,
  definitionSchema,
  scoreEvaluation,
  VERDICTS,
} from "@/lib/scorecards/definition";
import {
  reviewJudgements,
  validateReview,
  type ReviewInput,
} from "@/lib/reviews/review";
import {
  closeReviewItems,
  enqueueReview,
  nextInQueue,
} from "@/lib/reviews/queue";
import type { CriterionVerdict } from "@/lib/supabase/database.types";

/**
 * Human review of scores, the review queue, agent disputes and acknowledgements.
 * Reads that decide access go through the user's client (RLS); writes use the service
 * role after the checks here, as these tables are read-only to members.
 */

type Fail = { ok: false; message: string; errors?: Record<string, string> };
type Result<T = object> = ({ ok: true; message?: string } & T) | Fail;

const uuid = z.string().uuid();

async function membershipFor(orgId: string) {
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  return m ? { user, org: m.organization, role: m.role } : null;
}

/** Loads a call the user can see (RLS) and their membership in its organization. */
async function callFor(callId: string, permission?: Permission) {
  if (!uuid.safeParse(callId).success) return null;
  const supabase = await createClient();
  const { data: call } = await supabase
    .from("calls")
    .select("id, org_id, status, agent_id, final_evaluation_id")
    .eq("id", callId)
    .maybeSingle();
  if (!call) return null;
  const ctx = await membershipFor(call.org_id);
  if (!ctx) return null;
  if (permission && !can(ctx.role, permission)) return null;
  return { call, ...ctx };
}

function refreshCall(slug: string, callId: string) {
  revalidatePath(`/app/${slug}/calls/${callId}`);
  revalidatePath(`/app/${slug}/review`);
  revalidatePath(`/app/${slug}/calls`);
}

// ---------------------------------------------------------------------------
// Human review
// ---------------------------------------------------------------------------

const reviewSchema = z.object({
  baseEvaluationId: uuid,
  summary: z.string().trim().max(2000).nullable(),
  criteria: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        verdict: z.enum(VERDICTS),
        points: z.number().finite().nullable(),
        comment: z.string().trim().max(2000).nullable(),
      }),
    )
    .min(1)
    .max(60),
  disputes: z
    .array(
      z.object({
        id: uuid,
        decision: z.enum(["upheld", "rejected"]),
        note: z.string().trim().max(1000).nullable(),
      }),
    )
    .max(60),
});

export type ReviewPayload = z.infer<typeof reviewSchema>;

/**
 * Saves a reviewer's score as the call's final score. The AI score stays on record.
 * Open disputes on the score being revised must each be upheld or rejected.
 */
export async function submitReview(
  callId: string,
  payload: unknown,
): Promise<Result<{ nextCallId: string | null }>> {
  const parsed = reviewSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, message: "Invalid review." };
  return saveReview(callId, parsed.data, "review");
}

/**
 * Approves the AI's score as it stands: a reviewer's score with the same verdicts and points,
 * so the call records who checked it and when. The AI's score stays on record. A score the
 * agent disputed needs a full review, where the dispute is settled.
 */
export async function approveScore(
  callId: string,
  baseEvaluationId: string,
): Promise<Result> {
  if (!uuid.safeParse(baseEvaluationId).success)
    return { ok: false, message: "Invalid score." };
  const ctx = await callFor(callId, "reviews.score");
  if (!ctx)
    return { ok: false, message: "You don't have permission to review calls." };
  if (ctx.call.final_evaluation_id !== baseEvaluationId)
    return {
      ok: false,
      message:
        "This call was scored again. Reload the page to see the latest score.",
    };
  const admin = createAdminClient();
  const [{ data: base }, { data: scores }, { count: openDisputes }] =
    await Promise.all([
      admin
        .from("evaluations")
        .select("id, kind, summary")
        .eq("id", baseEvaluationId)
        .eq("call_id", callId)
        .maybeSingle(),
      admin
        .from("criterion_scores")
        .select("criterion_key, verdict, score")
        .eq("evaluation_id", baseEvaluationId),
      admin
        .from("disputes")
        .select("id", { count: "exact", head: true })
        .eq("evaluation_id", baseEvaluationId)
        .eq("status", "open"),
    ]);
  if (!base || !scores?.length)
    return { ok: false, message: "Score not found." };
  if (base.kind !== "ai")
    return { ok: false, message: "This score has already been reviewed." };
  if (openDisputes)
    return {
      ok: false,
      message:
        "The agent disputed this score. Review it instead, so the dispute is settled.",
    };
  return saveReview(
    callId,
    {
      baseEvaluationId,
      summary: base.summary,
      criteria: scores.map((s) => ({
        key: s.criterion_key,
        verdict: s.verdict,
        points: s.verdict === "partial" ? Number(s.score) : null,
        comment: null,
      })),
      disputes: [],
    },
    "approve",
  );
}

async function saveReview(
  callId: string,
  p: ReviewPayload,
  mode: "review" | "approve",
): Promise<Result<{ nextCallId: string | null }>> {
  const ctx = await callFor(callId, "reviews.score");
  if (!ctx)
    return { ok: false, message: "You don't have permission to review calls." };
  const { call, user, org } = ctx;
  if (call.final_evaluation_id !== p.baseEvaluationId)
    return {
      ok: false,
      message:
        "This call was scored again while you were reviewing. Reload the page to see the latest score.",
    };

  const admin = createAdminClient();
  const { data: base } = await admin
    .from("evaluations")
    .select(
      "id, kind, scorecard_version_id, transcript_id, resolution, coaching_tips",
    )
    .eq("id", p.baseEvaluationId)
    .eq("call_id", callId)
    .maybeSingle();
  if (!base) return { ok: false, message: "Score not found." };
  const [{ data: version }, { data: baseScores }, { data: openDisputes }] =
    await Promise.all([
      admin
        .from("scorecard_versions")
        .select("id, definition, pass_threshold")
        .eq("id", base.scorecard_version_id)
        .maybeSingle(),
      admin.from("criterion_scores").select("*").eq("evaluation_id", base.id),
      admin
        .from("disputes")
        .select("id, criterion_key")
        .eq("evaluation_id", base.id)
        .eq("status", "open"),
    ]);
  const def = definitionSchema.safeParse(version?.definition);
  if (!version || !def.success)
    return { ok: false, message: "This call's scorecard can't be read." };

  const inputs: ReviewInput[] = p.criteria;
  // A reviewer must say why for every change; an approval changes nothing.
  const errors = validateReview(
    def.data,
    inputs,
    (baseScores ?? []).map((s) => ({
      key: s.criterion_key,
      verdict: s.verdict,
      score: Number(s.score),
    })),
  );
  const decisions = new Map(p.disputes.map((d) => [d.id, d]));
  for (const d of openDisputes ?? [])
    if (!decisions.has(d.id))
      errors[d.criterion_key] = "Uphold or reject the agent's dispute";
  if (Object.keys(errors).length)
    return {
      ok: false,
      message:
        errors[""] ??
        (mode === "approve"
          ? "This score can't be approved as it stands. Choose Review evaluation instead."
          : "Check the highlighted criteria."),
      errors,
    };

  // The AI's verdicts, kept on the human score for agreement statistics.
  const aiByKey = new Map<string, CriterionVerdict>();
  if (base.kind === "ai") {
    for (const s of baseScores ?? []) aiByKey.set(s.criterion_key, s.verdict);
  } else {
    for (const s of baseScores ?? [])
      if (s.ai_verdict) aiByKey.set(s.criterion_key, s.ai_verdict);
  }

  const result = scoreEvaluation(
    def.data,
    Number(version.pass_threshold),
    reviewJudgements(
      inputs,
      (baseScores ?? []).map((s) => ({
        key: s.criterion_key,
        verdict: s.verdict,
        score: Number(s.score),
        reasoning: s.reasoning,
        evidence: s.evidence,
        start_ms: s.start_ms,
        end_ms: s.end_ms,
      })),
    ),
  );

  const { data: evaluation, error } = await admin
    .from("evaluations")
    .insert({
      org_id: call.org_id,
      call_id: callId,
      scorecard_version_id: version.id,
      transcript_id: base.transcript_id,
      kind: "human",
      evaluator_id: user.id,
      based_on_id: base.id,
      total_score: result.total,
      max_score: result.max,
      score_pct: result.pct,
      earned_pct: result.earnedPct,
      critical_rule: result.criticalRule,
      passed: result.passed,
      auto_failed: result.autoFailed,
      needs_review: false,
      summary: p.summary || null,
      // Observations from the AI audit carry over; the reviewer changes the verdicts.
      resolution: base.resolution,
      coaching_tips: base.coaching_tips,
    })
    .select("id")
    .single();
  if (error || !evaluation) {
    logger.error("review.save_failed", {
      call_id: callId,
      err: error?.message,
    });
    return { ok: false, message: "Couldn't save the review. Try again." };
  }
  await admin.from("criterion_scores").insert(
    result.criteria.map((c) => ({
      evaluation_id: evaluation.id,
      org_id: call.org_id,
      criterion_key: c.key,
      score: c.score,
      max_score: c.max_score,
      verdict: c.verdict,
      reasoning: c.reasoning || null,
      evidence: c.evidence,
      start_ms: c.start_ms,
      end_ms: c.end_ms,
      confidence: null,
      needs_review: false,
      ai_verdict: aiByKey.get(c.key) ?? null,
      area: c.area,
    })),
  );
  // Compliance findings (and their review decisions) follow the reviewed score.
  if (await carryFindings(admin, base.id, evaluation.id))
    await admin
      .from("evaluations")
      .update({ compliance_failed: true, passed: false })
      .eq("id", evaluation.id);

  const now = new Date().toISOString();
  await admin
    .from("calls")
    .update({
      final_evaluation_id: evaluation.id,
      status: "scored",
      reviewed_at: now,
      reviewed_by: user.id,
    })
    .eq("id", callId);

  // Alerts follow the reviewed score: raise missed criticals, resolve ones now met.
  const criticalKeys = allCriteria(def.data).filter((c) => c.critical);
  const failed = new Set(result.failedCritical.map((c) => c.key));
  if (failed.size) {
    const times = new Map(result.criteria.map((c) => [c.key, c.start_ms]));
    await admin.from("alerts").upsert(
      result.failedCritical.map((c) => ({
        org_id: call.org_id,
        call_id: callId,
        evaluation_id: evaluation.id,
        criterion_key: c.key,
        title: `Critical criterion missed: ${c.label}`.slice(0, 200),
        severity: "high" as const,
        start_ms: times.get(c.key) ?? null,
      })),
      { onConflict: "call_id,criterion_key", ignoreDuplicates: true },
    );
  }
  const cleared = criticalKeys
    .filter((c) => !failed.has(c.key))
    .map((c) => c.key);
  if (cleared.length)
    await admin
      .from("alerts")
      .update({ status: "resolved", resolved_by: user.id, resolved_at: now })
      .eq("call_id", callId)
      .in("criterion_key", cleared)
      .neq("status", "resolved");

  for (const d of openDisputes ?? []) {
    const decision = decisions.get(d.id)!;
    await admin
      .from("disputes")
      .update({
        status: decision.decision,
        resolution: decision.note || null,
        resolved_by: user.id,
        resolved_at: now,
      })
      .eq("id", d.id)
      .eq("status", "open");
  }
  await closeReviewItems(admin, callId, { status: "done", by: user.id });

  const changed = result.criteria.filter(
    (c) => aiByKey.get(c.key) && aiByKey.get(c.key) !== c.verdict,
  ).length;
  await audit({
    action: mode === "approve" ? "call.approved" : "call.reviewed",
    actorId: user.id,
    orgId: call.org_id,
    entityType: "call",
    entityId: callId,
    metadata: {
      pct: result.pct,
      changed_from_ai: changed,
      disputes: openDisputes?.length ?? 0,
    },
  });
  refreshCall(org.slug, callId);
  revalidatePath(`/app/${org.slug}/alerts`);
  return {
    ok: true,
    message: `${mode === "approve" ? "Evaluation approved" : "Review saved"}: ${result.pct}%${result.passed ? ", pass" : ", fail"}.`,
    nextCallId: await nextInQueue(admin, call.org_id, user.id, callId),
  };
}

// ---------------------------------------------------------------------------
// Queue management
// ---------------------------------------------------------------------------

export async function sendToReview(
  callId: string,
  note: string | null,
): Promise<Result> {
  const ctx = await callFor(callId, "reviews.score");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  if (!ctx.call.final_evaluation_id)
    return { ok: false, message: "Only scored calls can be reviewed." };
  const added = await enqueueReview(createAdminClient(), {
    orgId: ctx.call.org_id,
    callId,
    reason: "manual",
    createdBy: ctx.user.id,
    note: note?.trim() || null,
  });
  refreshCall(ctx.org.slug, callId);
  return {
    ok: true,
    message: added
      ? "Added to the review queue."
      : "Already in the review queue.",
  };
}

/** Assigns a call's open queue items to a reviewer (or unassigns with null). */
export async function assignReview(
  callId: string,
  assignee: string | null,
): Promise<Result> {
  const ctx = await callFor(callId, "reviews.score");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  const admin = createAdminClient();
  if (assignee) {
    if (!uuid.safeParse(assignee).success)
      return { ok: false, message: "Invalid reviewer." };
    const { data: m } = await admin
      .from("org_members")
      .select("role")
      .eq("org_id", ctx.call.org_id)
      .eq("user_id", assignee)
      .maybeSingle();
    if (!m || !can(m.role, "reviews.score"))
      return { ok: false, message: "That person can't review calls." };
  }
  await admin
    .from("review_queue_items")
    .update({ assigned_to: assignee })
    .eq("call_id", callId)
    .eq("status", "open");
  refreshCall(ctx.org.slug, callId);
  return { ok: true, message: assignee ? "Assigned." : "Unassigned." };
}

/** Takes a call out of the queue without reviewing it. Disputes need a decision instead. */
export async function dismissReview(callId: string): Promise<Result> {
  const ctx = await callFor(callId, "reviews.score");
  if (!ctx)
    return { ok: false, message: "You don't have permission to do that." };
  await closeReviewItems(createAdminClient(), callId, {
    status: "dismissed",
    by: ctx.user.id,
    reasons: ["critical_miss", "needs_review", "manual", "random_sample"],
  });
  refreshCall(ctx.org.slug, callId);
  return { ok: true, message: "Removed from the queue." };
}

export async function setReviewSample(
  orgId: string,
  pct: number,
): Promise<Result> {
  if (
    !uuid.safeParse(orgId).success ||
    !Number.isInteger(pct) ||
    pct < 0 ||
    pct > 100
  )
    return { ok: false, message: "Enter a whole number from 0 to 100." };
  const ctx = await membershipFor(orgId);
  if (!ctx || !can(ctx.role, "scorecards.manage"))
    return { ok: false, message: "You don't have permission to change this." };
  const { error } = await createAdminClient()
    .from("organizations")
    .update({ review_sample_pct: pct })
    .eq("id", orgId);
  if (error) return { ok: false, message: "Couldn't save." };
  await audit({
    action: "review.sample_changed",
    actorId: ctx.user.id,
    orgId,
    metadata: { pct },
  });
  revalidatePath(`/app/${ctx.org.slug}/review`);
  return {
    ok: true,
    message: pct
      ? `${pct}% of scored calls will be spot-checked.`
      : "Spot-checks turned off.",
  };
}

// ---------------------------------------------------------------------------
// Agents: disputes and acknowledgements
// ---------------------------------------------------------------------------

/** The agent row of the signed-in user for this call, if the call is theirs. */
async function ownCall(callId: string) {
  const ctx = await callFor(callId, "disputes.raise");
  if (!ctx?.call.agent_id) return null;
  const { data: agent } = await createAdminClient()
    .from("agents")
    .select("id")
    .eq("id", ctx.call.agent_id)
    .eq("user_id", ctx.user.id)
    .maybeSingle();
  return agent ? ctx : null;
}

export async function raiseDispute(
  callId: string,
  criterionKey: string,
  comment: string,
): Promise<Result> {
  const text = comment.trim();
  if (text.length < 5)
    return {
      ok: false,
      message: "Say why you disagree (at least a few words).",
    };
  if (text.length > 1000)
    return { ok: false, message: "Keep it under 1000 characters." };
  const ctx = await ownCall(callId);
  if (!ctx)
    return {
      ok: false,
      message: "You can only dispute scores on your own calls.",
    };
  const evaluationId = ctx.call.final_evaluation_id;
  if (!evaluationId)
    return { ok: false, message: "This call has no score yet." };

  const admin = createAdminClient();
  const { data: score } = await admin
    .from("criterion_scores")
    .select("id")
    .eq("evaluation_id", evaluationId)
    .eq("criterion_key", criterionKey)
    .maybeSingle();
  if (!score)
    return { ok: false, message: "That criterion isn't on this score." };
  const { error } = await admin.from("disputes").insert({
    org_id: ctx.call.org_id,
    call_id: callId,
    evaluation_id: evaluationId,
    criterion_key: criterionKey,
    raised_by: ctx.user.id,
    comment: text,
  });
  if (error?.code === "23505")
    return { ok: false, message: "You've already disputed this criterion." };
  if (error) return { ok: false, message: "Couldn't send the dispute." };
  await enqueueReview(admin, {
    orgId: ctx.call.org_id,
    callId,
    reason: "dispute",
    createdBy: ctx.user.id,
    note: text,
  });
  await audit({
    action: "dispute.raised",
    actorId: ctx.user.id,
    orgId: ctx.call.org_id,
    entityType: "call",
    entityId: callId,
    metadata: { criterion_key: criterionKey },
  });
  refreshCall(ctx.org.slug, callId);
  return {
    ok: true,
    message: "Dispute sent. A reviewer will look at it and decide.",
  };
}

export async function withdrawDispute(disputeId: string): Promise<Result> {
  if (!uuid.safeParse(disputeId).success)
    return { ok: false, message: "Dispute not found." };
  const user = await requireUser();
  const admin = createAdminClient();
  const { data: d } = await admin
    .from("disputes")
    .select("id, call_id, org_id, status, raised_by")
    .eq("id", disputeId)
    .maybeSingle();
  if (!d || d.raised_by !== user.id || d.status !== "open")
    return { ok: false, message: "This dispute can't be withdrawn." };
  const ctx = await ownCall(d.call_id);
  if (!ctx) return { ok: false, message: "This dispute can't be withdrawn." };
  await admin
    .from("disputes")
    .update({ status: "withdrawn", resolved_at: new Date().toISOString() })
    .eq("id", disputeId);
  const { count } = await admin
    .from("disputes")
    .select("id", { count: "exact", head: true })
    .eq("call_id", d.call_id)
    .eq("status", "open");
  if (!count)
    await closeReviewItems(admin, d.call_id, {
      status: "dismissed",
      by: user.id,
      reasons: ["dispute"],
    });
  refreshCall(ctx.org.slug, d.call_id);
  return { ok: true, message: "Dispute withdrawn." };
}

export async function acknowledgeScore(callId: string): Promise<Result> {
  const ctx = await ownCall(callId);
  if (!ctx || !ctx.call.final_evaluation_id)
    return {
      ok: false,
      message: "Only the agent on this call can acknowledge it.",
    };
  await createAdminClient()
    .from("evaluations")
    .update({
      acknowledged_at: new Date().toISOString(),
      acknowledged_by: ctx.user.id,
    })
    .eq("id", ctx.call.final_evaluation_id)
    .is("acknowledged_at", null);
  await audit({
    action: "score.acknowledged",
    actorId: ctx.user.id,
    orgId: ctx.call.org_id,
    entityType: "call",
    entityId: callId,
  });
  refreshCall(ctx.org.slug, callId);
  return { ok: true, message: "Thanks. Your reviewer can see you've read it." };
}
