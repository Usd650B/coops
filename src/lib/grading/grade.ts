import "server-only";
import { closeReviewItems, enqueueReview } from "@/lib/reviews/queue";
import { inSample } from "@/lib/reviews/review";
import type { ReviewReason } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";
import {
  allCriteria,
  definitionSchema,
  scoreEvaluation,
  type RawJudgement,
} from "@/lib/scorecards/definition";
import type { Segment } from "@/lib/providers/transcription/types";
import { fitReferences, type ReferenceDoc } from "./references";
import {
  getLLMProvider,
  LLMError,
  type LLMProvider,
} from "@/lib/providers/llm";
import {
  buildSystemPrompt,
  buildUserPrompt,
  cleanContactReason,
  MAX_KNOWN_REASONS,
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

/** The organization's most used contact-reason labels in the last 90 days. */
/** The organization's active reference documents, newest first, trimmed to fit the prompt. */
async function activeReferences(orgId: string): Promise<ReferenceDoc[]> {
  const { data } = await db()
    .from("reference_documents")
    .select("title, content")
    .eq("org_id", orgId)
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(50);
  return fitReferences(data ?? []);
}

async function recentReasons(orgId: string): Promise<string[]> {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data } = await db()
    .from("calls")
    .select("contact_reason")
    .eq("org_id", orgId)
    .not("contact_reason", "is", null)
    .gte("call_at", since)
    .order("call_at", { ascending: false })
    .limit(2000);
  const counts = new Map<string, { label: string; n: number }>();
  for (const r of data ?? []) {
    const label = r.contact_reason!;
    const k = label.toLowerCase();
    const c = counts.get(k) ?? { label, n: 0 };
    c.n++;
    counts.set(k, c);
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, MAX_KNOWN_REASONS)
    .map((c) => c.label);
}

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
  documentTitles: string[] = [],
): RawJudgement[] {
  return output.criteria.map((c) => {
    const source = matchSource(c.source, documentTitles);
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
      // A verdict that names no real source is not grounded in the organization's documents:
      // keep it below the review threshold so a person checks it.
      confidence: Number.isFinite(c.confidence)
        ? source
          ? c.confidence
          : Math.min(c.confidence, UNGROUNDED_CONFIDENCE)
        : null,
      source,
      requirement:
        c.requirement.replace(/\s+/g, " ").trim().slice(0, 500) || null,
    };
  });
}

/**
 * Whether a call is audited as soon as it is prepared. Calls from a phone system are; uploaded
 * calls wait on the preparation page until someone presses "Audit".
 */
export async function autoAuditsAfterPreparing(
  callId: string,
): Promise<boolean> {
  const { data } = await db()
    .from("calls")
    .select("source")
    .eq("id", callId)
    .maybeSingle();
  return !!data && data.source !== "upload";
}

/** Confidence given to a verdict whose source is missing or not one of the documents. */
export const UNGROUNDED_CONFIDENCE = 0.5;

/**
 * The model's source, checked against what it was actually given: "Scorecard" or the exact
 * title of an active reference document (case and spacing ignored). Anything else is null.
 */
export function matchSource(
  source: string | null,
  documentTitles: string[],
): string | null {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const s = norm(source ?? "");
  if (!s) return null;
  if (s === "scorecard") return "Scorecard";
  return documentTitles.find((t) => norm(t) === s) ?? null;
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
    .select("id, org_id, status, audited, final_evaluation_id")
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

  const [knownReasons, references] = await Promise.all([
    recentReasons(call.org_id),
    activeReferences(call.org_id),
  ]);
  let response;
  try {
    const provider = (deps.provider ?? getLLMProvider)();
    response = await provider.grade({
      system: buildSystemPrompt(definition.data, references),
      user: buildUserPrompt(segments, knownReasons),
    });
  } catch (err) {
    const e =
      err instanceof LLMError
        ? err
        : new LLMError(String(err).slice(0, 300), true);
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
    toJudgements(
      response.output,
      segments,
      references.map((r) => r.title),
    ),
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
      source: c.source ?? null,
      requirement: c.requirement ?? null,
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

  // A human review stays the final score; a new AI score is kept alongside it.
  const { data: final } = call.final_evaluation_id
    ? await supabase
        .from("evaluations")
        .select("kind")
        .eq("id", call.final_evaluation_id)
        .maybeSingle()
    : { data: null };
  const humanFinal = final?.kind === "human";
  const state = humanFinal
    ? "scored"
    : result.needsReview
      ? "needs_review"
      : "scored";
  await supabase
    .from("calls")
    .update({
      status: state,
      scorecard_version_id: version.id,
      graded_at: new Date().toISOString(),
      grading_error: null,
      contact_reason: cleanContactReason(response.output.contact_reason),
      customer_sentiment: response.output.customer_sentiment,
      ...(humanFinal ? {} : { final_evaluation_id: evaluation.id }),
    })
    .eq("id", callId);

  if (!humanFinal) {
    // Items from an earlier AI score no longer apply; queue what this one needs.
    await closeReviewItems(supabase, callId, {
      status: "dismissed",
      reasons: ["needs_review", "critical_miss", "random_sample"],
    });
    const reasons: ReviewReason[] = [];
    if (result.autoFailed) reasons.push("critical_miss");
    if (result.needsReview) reasons.push("needs_review");
    if (!reasons.length) {
      const { data: org } = await supabase
        .from("organizations")
        .select("review_sample_pct")
        .eq("id", call.org_id)
        .maybeSingle();
      if (inSample(org?.review_sample_pct ?? 0, Math.random()))
        reasons.push("random_sample");
    }
    for (const reason of reasons)
      await enqueueReview(supabase, {
        orgId: call.org_id,
        callId,
        reason,
      }).catch((err) =>
        logger.warn("call.review_enqueue_failed", {
          call_id: callId,
          err: String(err),
        }),
      );
  }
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
