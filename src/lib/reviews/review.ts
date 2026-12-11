/**
 * Human review of a score (client-safe: the review form runs it live, the server again).
 * A reviewer gives a verdict per criterion; the points follow the same rules as AI scores
 * (scoreEvaluation), so a human score and an AI score are always comparable.
 */

import {
  allCriteria,
  type Criterion,
  type Definition,
  type RawJudgement,
} from "@/lib/scorecards/definition";
import type {
  CriterionVerdict,
  ReviewReason,
} from "@/lib/supabase/database.types";

export type ReviewInput = {
  key: string;
  verdict: CriterionVerdict;
  /** Only for "partial" on a partial-credit criterion. */
  points: number | null;
  comment: string | null;
};

/** What the reviewer started from (the score being revised), per criterion. */
export type BaseScore = {
  key: string;
  verdict: CriterionVerdict;
  score: number;
  reasoning: string | null;
  evidence: string | null;
  start_ms: number | null;
  end_ms: number | null;
};

export const REVIEW_REASON_LABEL: Record<ReviewReason, string> = {
  dispute: "Disputed by agent",
  critical_miss: "Critical miss",
  needs_review: "AI unsure",
  manual: "Sent for review",
  random_sample: "Spot-check",
};

/** Queue order: what most needs a human first. */
export const REVIEW_REASON_PRIORITY: Record<ReviewReason, number> = {
  dispute: 0,
  critical_miss: 1,
  needs_review: 2,
  manual: 3,
  random_sample: 4,
};

export function allowedVerdicts(c: Criterion): CriterionVerdict[] {
  return [
    "met",
    ...(c.type === "scale" ? (["partial"] as const) : []),
    "not_met",
    ...(c.allow_na ? (["not_applicable"] as const) : []),
  ];
}

/**
 * Whether a reviewer's answer changes the score being revised: another verdict, or other
 * points on a partly met criterion.
 */
export function changedFromBase(
  input: Pick<ReviewInput, "verdict" | "points">,
  base: Pick<BaseScore, "verdict" | "score"> | undefined,
): boolean {
  if (!base || base.verdict !== input.verdict) return true;
  return (
    input.verdict === "partial" &&
    input.points != null &&
    Math.abs(input.points - base.score) > 1e-6
  );
}

/**
 * Checks a review against the scorecard. Returns problems by criterion key ("" = whole form).
 * Given the score being revised, every change needs a reason.
 */
export function validateReview(
  definition: Definition,
  inputs: ReviewInput[],
  base?: Pick<BaseScore, "key" | "verdict" | "score">[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  const byKey = new Map(inputs.map((i) => [i.key, i]));
  const baseByKey = new Map((base ?? []).map((b) => [b.key, b]));
  for (const c of allCriteria(definition)) {
    const i = byKey.get(c.key);
    if (!i) {
      errors[c.key] = "Choose a verdict";
      continue;
    }
    if (!allowedVerdicts(c).includes(i.verdict)) {
      errors[c.key] =
        i.verdict === "partial"
          ? "This criterion is yes/no"
          : "This criterion can't be not applicable";
      continue;
    }
    if (i.verdict === "partial") {
      if (
        i.points == null ||
        !Number.isFinite(i.points) ||
        i.points <= 0 ||
        i.points >= c.points
      )
        errors[c.key] =
          `Partial points must be more than 0 and less than ${c.points}`;
    }
    if (i.comment && i.comment.length > 2000)
      errors[c.key] = "Comment is too long (2000 characters max)";
    else if (
      base &&
      !errors[c.key] &&
      !i.comment?.trim() &&
      changedFromBase(i, baseByKey.get(c.key))
    )
      errors[c.key] = "Say why you changed it";
  }
  const known = new Set(allCriteria(definition).map((c) => c.key));
  if (inputs.some((i) => !known.has(i.key)))
    errors[""] = "The scorecard changed. Reload the page and try again.";
  return errors;
}

/**
 * Turns a review into judgements for scoreEvaluation. Evidence and its time are kept from
 * the score being revised; the reviewer's comment replaces the reasoning when given.
 */
export function reviewJudgements(
  inputs: ReviewInput[],
  base: BaseScore[],
): RawJudgement[] {
  const baseByKey = new Map(base.map((b) => [b.key, b]));
  return inputs.map((i) => {
    const b = baseByKey.get(i.key);
    const changed = !b || b.verdict !== i.verdict;
    return {
      key: i.key,
      verdict: i.verdict,
      score: i.verdict === "partial" ? i.points : null,
      // Empty when the reviewer changed the verdict without a comment: the old
      // reasoning argued for the old verdict.
      reasoning: i.comment?.trim() || (changed ? "" : (b?.reasoning ?? "")),
      evidence: b?.evidence ?? null,
      start_ms: b?.start_ms ?? null,
      end_ms: b?.end_ms ?? null,
      confidence: 1,
    };
  });
}

/** Whether a scored call goes to the spot-check queue. `rand` in [0, 1). */
export function inSample(pct: number, rand: number): boolean {
  return pct > 0 && rand * 100 < pct;
}
