import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";
import {
  allCriteria,
  definitionSchema,
  scoreEvaluation,
  type RawJudgement,
} from "@/lib/scorecards/definition";
import type { Segment } from "@/lib/providers/transcription/types";
import { getLLMProvider, LLMError, type LLMProvider } from "@/lib/providers/llm";
import {
  buildSystemPrompt,
  buildUserPrompt,
  PROMPT_VERSION,
  type GradeOutput,
} from "./prompt";

export type GradeOutcome =
  | { state: "scored" | "needs_review"; evaluationId: string; pct: number }
  | { state: "skipped"; message: string }
  | { state: "failed"; message: string; retryable: boolean };

/** Calls in these states can be graded (or graded again). */
const GRADABLE = new Set(["transcribed", "grading", "scored", "needs_review"]);

const db = () => createAdminClient();

async function logRun(
  orgId: string,
  callId: string,
  status: "succeeded" | "failed",
  error?: string,
) {
  const now = new Date().toISOString();
  await db()
    .from("job_runs")
    .insert({
      org_id: orgId,
      call_id: callId,
      stage: "grade",
      status,
      error: error ?? null,
      started_at: now,
      finished_at: now,
    });
}

/** Maps the model's per-criterion answers onto transcript times. */
export function toJudgements(
  output: GradeOutput,
  segments: Segment[],
): RawJudgement[] {
  return output.criteria.map((c) => {
    const seg =
      c.turn != null && c.turn >= 0 && c.turn < segments.length
        ? segments[c.turn]
        : undefined;
    return {
      key: c.key,
      verdict: c.verdict,
      score: c.points_awarded,
      reasoning: c.reasoning.slice(0, 2000),
      evidence: c.evidence_quote ? c.evidence_quote.slice(0, 1000) : null,
      start_ms: seg?.start_ms ?? null,
      end_ms: seg?.end_ms ?? null,
      confidence: Number.isFinite(c.confidence) ? c.confidence : null,
    };
  });
}

async function setError(callId: string, message: string) {
  await db()
    .from("calls")
    .update({ status: "transcribed", grading_error: message.slice(0, 500) })
    .eq("id", callId);
}

/**
 * Grades one transcribed call against the organization's default scorecard and stores the
 * evaluation, per-criterion scores and alerts. Never throws: failures are recorded on the
 * call (`grading_error`) and returned, with `retryable` telling the job whether to try again.
 */
export async function gradeCall(
  callId: string,
  deps: { provider?: () => LLMProvider } = {},
): Promise<GradeOutcome> {
  const supabase = db();
  const { data: call } = await supabase
    .from("calls")
    .select("id, org_id, status, audited")
    .eq("id", callId)
    .maybeSingle();
  if (!call) return { state: "skipped", message: "Call not found." };
  if (!GRADABLE.has(call.status))
    return { state: "skipped", message: `Call is ${call.status}.` };

  const { data: card } = await supabase
    .from("scorecards")
    .select("id, current_version_id")
    .eq("org_id", call.org_id)
    .eq("is_default", true)
    .eq("archived", false)
    .maybeSingle();
  const { data: version } = card?.current_version_id
    ? await supabase
        .from("scorecard_versions")
        .select("id, definition, pass_threshold")
        .eq("id", card.current_version_id)
        .maybeSingle()
    : { data: null };
  const definition = definitionSchema.safeParse(version?.definition);
  if (!version || !definition.success) {
    const message =
      "No default scorecard. Add one in Settings → Scorecards, then grade this call.";
    await setError(callId, message);
    return { state: "skipped", message };
  }

  const { data: transcript } = await supabase
    .from("transcripts")
    .select("id, segments")
    .eq("call_id", callId)
    .maybeSingle();
  const segments = (Array.isArray(transcript?.segments)
    ? transcript.segments
    : []) as unknown as Segment[];
  if (!transcript || segments.length === 0) {
    const message = "The transcript is empty, so there is nothing to grade.";
    await setError(callId, message);
    return { state: "skipped", message };
  }

  await supabase
    .from("calls")
    .update({ status: "grading", grading_error: null })
    .eq("id", callId);

  let response;
  try {
    const provider = (deps.provider ?? getLLMProvider)();
    response = await provider.grade({
      system: buildSystemPrompt(definition.data),
      user: buildUserPrompt(segments),
    });
  } catch (err) {
    const e =
      err instanceof LLMError ? err : new LLMError(String(err).slice(0, 300), true);
    await setError(callId, e.message);
    await logRun(call.org_id, callId, "failed", e.message);
    logger.warn("call.grade_failed", {
      call_id: callId,
      retryable: e.retryable,
      err: e.message,
    });
    return { state: "failed", message: e.message, retryable: e.retryable };
  }

  const result = scoreEvaluation(
    definition.data,
    Number(version.pass_threshold),
    toJudgements(response.output, segments),
  );

  const { data: evaluation, error: evalError } = await supabase
    .from("evaluations")
    .insert({
      org_id: call.org_id,
      call_id: callId,
      scorecard_version_id: version.id,
      transcript_id: transcript.id,
      kind: "ai",
      prompt_version: PROMPT_VERSION,
      model: response.model,
      total_score: result.total,
      max_score: result.max,
      score_pct: result.pct,
      passed: result.passed,
      auto_failed: result.autoFailed,
      needs_review: result.needsReview,
      summary: response.output.summary.slice(0, 2000),
      input_tokens: response.inputTokens,
      output_tokens: response.outputTokens,
    })
    .select("id")
    .single();
  if (evalError || !evaluation) {
    const message = "Saving the score failed. Coops will retry.";
    await setError(callId, message);
    logger.error("call.grade_save_failed", {
      call_id: callId,
      err: evalError?.message,
    });
    return { state: "failed", message, retryable: true };
  }

  await supabase.from("criterion_scores").insert(
    result.criteria.map((c) => ({
      evaluation_id: evaluation.id,
      org_id: call.org_id,
      criterion_key: c.key,
      score: c.score,
      max_score: c.max_score,
      verdict: c.verdict,
      reasoning: c.reasoning,
      evidence: c.evidence,
      start_ms: c.start_ms,
      end_ms: c.end_ms,
      confidence: c.confidence,
      needs_review: c.needs_review,
    })),
  );

  if (result.failedCritical.length > 0) {
    const times = new Map(result.criteria.map((c) => [c.key, c.start_ms]));
    await supabase.from("alerts").upsert(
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

  const state = result.needsReview ? "needs_review" : "scored";
  await supabase
    .from("calls")
    .update({
      status: state,
      scorecard_version_id: version.id,
      graded_at: new Date().toISOString(),
      grading_error: null,
    })
    .eq("id", callId);
  await logRun(call.org_id, callId, "succeeded");
  logger.info("call.graded", {
    call_id: callId,
    pct: result.pct,
    passed: result.passed,
    auto_failed: result.autoFailed,
    criteria: allCriteria(definition.data).length,
    model: response.model,
  });
  return { state, evaluationId: evaluation.id, pct: result.pct };
}
