import { z } from "zod";

/**
 * Scorecard definitions and scoring rules. Shared by the builder (client), the server actions
 * that publish versions, and the grader. Pure: no I/O.
 */

export const CRITERION_TYPES = ["yes_no", "scale"] as const;
export type CriterionType = (typeof CRITERION_TYPES)[number];

const keySchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_]{0,63}$/, "Use lowercase letters, numbers and _");

export const criterionSchema = z.object({
  key: keySchema,
  label: z.string().trim().min(2, "Name each criterion").max(120),
  guidance: z
    .string()
    .trim()
    .max(1000, "Keep guidance under 1,000 characters")
    .default(""),
  points: z.coerce
    .number()
    .int("Points must be a whole number")
    .min(1, "At least 1 point")
    .max(100, "At most 100 points"),
  type: z.enum(CRITERION_TYPES).default("yes_no"),
  critical: z.boolean().default(false),
  allow_na: z.boolean().default(false),
});
export type Criterion = z.infer<typeof criterionSchema>;

export const sectionSchema = z.object({
  title: z.string().trim().min(1, "Name each section").max(80),
  criteria: z
    .array(criterionSchema)
    .min(1, "Each section needs at least one criterion")
    .max(30),
});
export type Section = z.infer<typeof sectionSchema>;

export const definitionSchema = z
  .object({
    sections: z.array(sectionSchema).min(1, "Add at least one section").max(12),
  })
  .superRefine((d, ctx) => {
    const seen = new Set<string>();
    for (const s of d.sections)
      for (const c of s.criteria) {
        if (seen.has(c.key))
          ctx.addIssue({
            code: "custom",
            message: `Two criteria share the key "${c.key}"`,
          });
        seen.add(c.key);
      }
    if (seen.size > 60)
      ctx.addIssue({ code: "custom", message: "At most 60 criteria" });
  });
export type Definition = z.infer<typeof definitionSchema>;

export function allCriteria(d: Definition): Criterion[] {
  return d.sections.flatMap((s) => s.criteria);
}

export function maxScore(d: Definition): number {
  return allCriteria(d).reduce((sum, c) => sum + c.points, 0);
}

/** A key from a label: "Verified identity" -> "verified_identity". */
export function keyFromLabel(label: string, taken: Iterable<string> = []): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 56) || "criterion";
  const used = new Set(taken);
  let key = /^[a-z0-9]/.test(base) ? base : `c_${base}`;
  for (let i = 2; used.has(key); i++) key = `${base.slice(0, 56)}_${i}`;
  return key;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export const VERDICTS = ["met", "partial", "not_met", "not_applicable"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** What the grader said about one criterion, before the rules are applied. */
export type RawJudgement = {
  key: string;
  verdict: Verdict;
  /** Points the grader gave for a partial "scale" criterion. Ignored otherwise. */
  score: number | null;
  reasoning: string;
  evidence: string | null;
  start_ms: number | null;
  end_ms: number | null;
  confidence: number | null;
  /** Where the rule applied comes from: "Scorecard" or a reference document's title. */
  source?: string | null;
  /** The requirement the verdict was judged against. */
  requirement?: string | null;
};

export type ScoredCriterion = RawJudgement & {
  score: number;
  max_score: number;
  needs_review: boolean;
};

export type ScoreResult = {
  criteria: ScoredCriterion[];
  total: number;
  max: number;
  pct: number;
  passed: boolean;
  autoFailed: boolean;
  /** Critical criteria that were missed. */
  failedCritical: Criterion[];
  needsReview: boolean;
};

/** Below this confidence a criterion, and so the call, is sent for human review. */
export const REVIEW_CONFIDENCE = 0.6;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Applies the scorecard's rules to the grader's judgements:
 *   - met = full points, not met = 0, partial = the grader's points (scale criteria only,
 *     clamped to 0..points; on yes/no criteria a partial counts as not met);
 *   - "not applicable" removes the criterion from the maximum, if the criterion allows it;
 *   - a missed critical criterion zeroes the whole call (auto-fail);
 *   - a criterion the grader skipped or was unsure about is marked for review.
 */
export function scoreEvaluation(
  definition: Definition,
  passThreshold: number,
  judgements: RawJudgement[],
): ScoreResult {
  const byKey = new Map(judgements.map((j) => [j.key, j]));
  const criteria: ScoredCriterion[] = [];
  const failedCritical: Criterion[] = [];
  let total = 0;
  let max = 0;
  let needsReview = false;

  for (const c of allCriteria(definition)) {
    const j = byKey.get(c.key);
    if (!j) {
      needsReview = true;
      criteria.push({
        key: c.key,
        verdict: "not_met",
        score: 0,
        max_score: c.points,
        reasoning: "The grader did not return a verdict for this criterion.",
        evidence: null,
        start_ms: null,
        end_ms: null,
        confidence: 0,
        needs_review: true,
      });
      max += c.points;
      if (c.critical) failedCritical.push(c);
      continue;
    }

    let verdict: Verdict = j.verdict;
    if (verdict === "not_applicable" && !c.allow_na) verdict = "not_met";
    if (verdict === "partial" && c.type === "yes_no") verdict = "not_met";

    let score = 0;
    if (verdict === "met") score = c.points;
    else if (verdict === "partial")
      score = round2(Math.min(c.points, Math.max(0, j.score ?? c.points / 2)));

    const confidence =
      j.confidence == null ? null : Math.min(1, Math.max(0, j.confidence));
    const unsure =
      (confidence != null && confidence < REVIEW_CONFIDENCE) ||
      verdict !== j.verdict;
    if (unsure) needsReview = true;

    const applicable = verdict !== "not_applicable";
    if (applicable) {
      max += c.points;
      total += score;
    }
    if (c.critical && verdict === "not_met") failedCritical.push(c);

    criteria.push({
      ...j,
      verdict,
      score,
      max_score: applicable ? c.points : 0,
      confidence,
      needs_review: unsure,
    });
  }

  const autoFailed = failedCritical.length > 0;
  if (autoFailed) total = 0;
  const pct = max > 0 ? round2((total / max) * 100) : 100;
  return {
    criteria,
    total: round2(total),
    max: max > 0 ? max : maxScore(definition),
    pct,
    passed: !autoFailed && pct >= passThreshold,
    autoFailed,
    failedCritical,
    needsReview,
  };
}
