"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  definitionSchema,
  scoreEvaluation,
  VERDICTS,
} from "@/lib/scorecards/definition";
import { reviewJudgements, validateReview } from "@/lib/reviews/review";
import {
  MAX_CALIBRATION_CALLS,
  MAX_CALIBRATION_PEOPLE,
} from "@/lib/reviews/calibration";
import { calibrationBasis } from "@/lib/reviews/calibration-data";
import type { CriterionVerdict } from "@/lib/supabase/database.types";

/**
 * Calibration sessions: a lead picks scored calls and reviewers; each reviewer scores the
 * calls blind; the results show how far apart reviewers (and the AI) are. These tables
 * are read-only to members, so writes go through the service role after the checks here.
 */

type Fail = { ok: false; message: string; errors?: Record<string, string> };
type Result<T = object> = ({ ok: true; message?: string } & T) | Fail;

const uuid = z.string().uuid();

async function membershipFor(orgId: string) {
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  return m ? { user, org: m.organization, role: m.role } : null;
}

const createSchema = z.object({
  name: z.string().trim().min(1, "Name the session").max(80),
  notes: z.string().trim().max(1000).nullable(),
  dueAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  callIds: z
    .array(uuid)
    .min(1, "Pick at least one call")
    .max(MAX_CALIBRATION_CALLS, `At most ${MAX_CALIBRATION_CALLS} calls`),
  participantIds: z
    .array(uuid)
    .min(2, "Pick at least two reviewers")
    .max(MAX_CALIBRATION_PEOPLE, `At most ${MAX_CALIBRATION_PEOPLE} reviewers`),
});

export async function createCalibrationSession(
  orgId: string,
  input: unknown,
): Promise<Result<{ sessionId: string }>> {
  if (!uuid.safeParse(orgId).success)
    return { ok: false, message: "Organization not found." };
  const ctx = await membershipFor(orgId);
  if (!ctx || !can(ctx.role, "scorecards.manage"))
    return {
      ok: false,
      message:
        "Only owners, admins and QA leads can start calibration sessions.",
    };
  const parsed = createSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the form.",
    };
  const p = parsed.data;
  const callIds = [...new Set(p.callIds)];
  const people = [...new Set(p.participantIds)];

  const admin = createAdminClient();
  const [{ data: calls }, { data: members }] = await Promise.all([
    admin
      .from("calls")
      .select("id, final_evaluation_id")
      .eq("org_id", orgId)
      .in("id", callIds),
    admin
      .from("org_members")
      .select("user_id, role")
      .eq("org_id", orgId)
      .in("user_id", people),
  ]);
  if ((calls ?? []).length !== callIds.length)
    return {
      ok: false,
      message: "Some of those calls aren't in this organization.",
    };
  if ((calls ?? []).some((c) => !c.final_evaluation_id))
    return { ok: false, message: "Only scored calls can be calibrated." };
  if (
    (members ?? []).length !== people.length ||
    (members ?? []).some((m) => !can(m.role, "reviews.score"))
  )
    return {
      ok: false,
      message: "Every participant must be able to review calls.",
    };

  const { data: session, error } = await admin
    .from("calibration_sessions")
    .insert({
      org_id: orgId,
      name: p.name,
      notes: p.notes || null,
      due_at: p.dueAt,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error || !session) {
    logger.error("calibration.create_failed", { err: error?.message });
    return { ok: false, message: "Couldn't create the session. Try again." };
  }
  const [{ error: e1 }, { error: e2 }] = await Promise.all([
    admin.from("calibration_calls").insert(
      callIds.map((id, i) => ({
        session_id: session.id,
        call_id: id,
        org_id: orgId,
        position: i,
      })),
    ),
    admin.from("calibration_participants").insert(
      people.map((id) => ({
        session_id: session.id,
        user_id: id,
        org_id: orgId,
      })),
    ),
  ]);
  if (e1 || e2) {
    await admin.from("calibration_sessions").delete().eq("id", session.id);
    return { ok: false, message: "Couldn't create the session. Try again." };
  }
  await audit({
    action: "calibration.created",
    actorId: ctx.user.id,
    orgId,
    entityType: "calibration_session",
    entityId: session.id,
    metadata: { calls: callIds.length, participants: people.length },
  });
  revalidatePath(`/app/${ctx.org.slug}/calibration`);
  return { ok: true, message: "Session created.", sessionId: session.id };
}

/** Loads a session and the signed-in user's place in it. */
async function sessionFor(sessionId: string) {
  if (!uuid.safeParse(sessionId).success) return null;
  const admin = createAdminClient();
  const { data: session } = await admin
    .from("calibration_sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session) return null;
  const ctx = await membershipFor(session.org_id);
  if (!ctx) return null;
  const { data: me } = await admin
    .from("calibration_participants")
    .select("user_id")
    .eq("session_id", sessionId)
    .eq("user_id", ctx.user.id)
    .maybeSingle();
  return {
    session,
    ...ctx,
    participant: Boolean(me) && can(ctx.role, "reviews.score"),
    manager: can(ctx.role, "scorecards.manage"),
  };
}

const scoreSchema = z.object({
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
});

/** Saves (or replaces) a participant's blind score for one call of an open session. */
export async function submitCalibration(
  sessionId: string,
  callId: string,
  payload: unknown,
): Promise<Result> {
  const parsed = scoreSchema.safeParse(payload);
  if (!parsed.success || !uuid.safeParse(callId).success)
    return { ok: false, message: "Invalid score." };
  const ctx = await sessionFor(sessionId);
  if (!ctx?.participant)
    return { ok: false, message: "You're not a reviewer in this session." };
  if (ctx.session.status !== "open")
    return { ok: false, message: "This session is closed." };

  const admin = createAdminClient();
  const { data: link } = await admin
    .from("calibration_calls")
    .select("call_id")
    .eq("session_id", sessionId)
    .eq("call_id", callId)
    .maybeSingle();
  if (!link) return { ok: false, message: "That call isn't in this session." };

  const { version, aiScores, transcriptId } = await calibrationBasis(callId);
  const def = definitionSchema.safeParse(version?.definition);
  if (!version || !def.success)
    return { ok: false, message: "This call's scorecard can't be read." };
  const errors = validateReview(def.data, parsed.data.criteria);
  if (Object.keys(errors).length)
    return {
      ok: false,
      message: errors[""] ?? "Score every criterion.",
      errors,
    };

  const result = scoreEvaluation(
    def.data,
    Number(version.pass_threshold),
    reviewJudgements(parsed.data.criteria, []),
  );
  const aiByKey = new Map<string, CriterionVerdict>(
    aiScores.map((s) => [s.criterion_key, s.verdict]),
  );

  // Re-scoring while the session is open replaces the earlier score.
  await admin
    .from("evaluations")
    .delete()
    .eq("calibration_session_id", sessionId)
    .eq("call_id", callId)
    .eq("evaluator_id", ctx.user.id)
    .eq("kind", "calibration");
  const { data: evaluation, error } = await admin
    .from("evaluations")
    .insert({
      org_id: ctx.session.org_id,
      call_id: callId,
      scorecard_version_id: version.id,
      transcript_id: transcriptId,
      kind: "calibration",
      calibration_session_id: sessionId,
      evaluator_id: ctx.user.id,
      total_score: result.total,
      max_score: result.max,
      score_pct: result.pct,
      earned_pct: result.earnedPct,
      critical_rule: result.criticalRule,
      passed: result.passed,
      auto_failed: result.autoFailed,
      needs_review: false,
      summary: parsed.data.summary || null,
    })
    .select("id")
    .single();
  if (error || !evaluation) {
    logger.error("calibration.score_failed", { err: error?.message });
    return { ok: false, message: "Couldn't save your score. Try again." };
  }
  await admin.from("criterion_scores").insert(
    result.criteria.map((c) => ({
      evaluation_id: evaluation.id,
      org_id: ctx.session.org_id,
      criterion_key: c.key,
      score: c.score,
      max_score: c.max_score,
      verdict: c.verdict,
      reasoning: c.reasoning || null,
      evidence: null,
      start_ms: null,
      end_ms: null,
      confidence: null,
      needs_review: false,
      ai_verdict: aiByKey.get(c.key) ?? null,
      area: c.area,
    })),
  );
  revalidatePath(`/app/${ctx.org.slug}/calibration/${sessionId}`);
  return { ok: true, message: `Score saved: ${result.pct}%.` };
}

export async function setCalibrationStatus(
  sessionId: string,
  status: "open" | "closed",
): Promise<Result> {
  const ctx = await sessionFor(sessionId);
  if (!ctx?.manager)
    return { ok: false, message: "You don't have permission to do that." };
  await createAdminClient()
    .from("calibration_sessions")
    .update({
      status,
      closed_at: status === "closed" ? new Date().toISOString() : null,
    })
    .eq("id", sessionId);
  await audit({
    action: status === "closed" ? "calibration.closed" : "calibration.reopened",
    actorId: ctx.user.id,
    orgId: ctx.session.org_id,
    entityType: "calibration_session",
    entityId: sessionId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calibration`);
  revalidatePath(`/app/${ctx.org.slug}/calibration/${sessionId}`);
  return {
    ok: true,
    message:
      status === "closed"
        ? "Session closed. Everyone can now see the results."
        : "Session reopened.",
  };
}

export async function deleteCalibrationSession(
  sessionId: string,
): Promise<Result> {
  const ctx = await sessionFor(sessionId);
  if (!ctx?.manager)
    return { ok: false, message: "You don't have permission to do that." };
  await createAdminClient()
    .from("calibration_sessions")
    .delete()
    .eq("id", sessionId);
  await audit({
    action: "calibration.deleted",
    actorId: ctx.user.id,
    orgId: ctx.session.org_id,
    entityType: "calibration_session",
    entityId: sessionId,
  });
  revalidatePath(`/app/${ctx.org.slug}/calibration`);
  return { ok: true, message: "Session deleted." };
}
