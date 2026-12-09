/**
 * Calibration results: how closely reviewers (and the AI) agree when they score the same
 * calls blind. Pure, so it can be unit-tested and run on the server.
 */

import type { CriterionVerdict } from "@/lib/supabase/database.types";

export const MAX_CALIBRATION_CALLS = 20;
export const MAX_CALIBRATION_PEOPLE = 20;

export type CalibrationScore = {
  reviewerId: string;
  pct: number;
  verdicts: Record<string, CriterionVerdict>;
};

export type CalibrationCallInput = {
  callId: string;
  reviews: CalibrationScore[];
  ai: { pct: number; verdicts: Record<string, CriterionVerdict> } | null;
};

export type CriterionResult = {
  key: string;
  verdicts: Record<string, CriterionVerdict>;
  /** Most common reviewer verdict; null when reviewers are evenly split. */
  consensus: CriterionVerdict | null;
  /** Share of reviewers who gave the most common verdict (1 = all agree). */
  agreement: number;
  ai: CriterionVerdict | null;
};

export type CallResult = {
  callId: string;
  criteria: CriterionResult[];
  agreement: number | null;
  meanPct: number | null;
  minPct: number | null;
  maxPct: number | null;
  aiPct: number | null;
};

export type ReviewerResult = {
  reviewerId: string;
  /** Share of criteria where this reviewer matched the consensus. */
  agreement: number | null;
  /** Average of (this reviewer's score − the group's average score), in points of %. */
  avgDiff: number | null;
  scored: number;
};

export type CalibrationResult = {
  calls: CallResult[];
  agreement: number | null;
  reviewers: ReviewerResult[];
  /** Share of criteria where the AI matched the reviewers' consensus. */
  aiAgreement: number | null;
  /** Criteria reviewers agree on least, lowest first. */
  hardest: { key: string; agreement: number }[];
};

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const mean = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

export function computeCalibration(
  criterionKeys: string[],
  calls: CalibrationCallInput[],
): CalibrationResult {
  const perReviewer = new Map<
    string,
    { match: number; total: number; diffs: number[]; scored: number }
  >();
  const perCriterion = new Map<string, number[]>();
  let aiMatch = 0;
  let aiTotal = 0;

  const callResults: CallResult[] = calls.map((call) => {
    const pcts = call.reviews.map((r) => r.pct);
    const groupMean = mean(pcts);
    for (const r of call.reviews) {
      const s = perReviewer.get(r.reviewerId) ?? {
        match: 0,
        total: 0,
        diffs: [],
        scored: 0,
      };
      s.scored++;
      if (groupMean != null && call.reviews.length > 1)
        s.diffs.push(r.pct - groupMean);
      perReviewer.set(r.reviewerId, s);
    }

    const criteria: CriterionResult[] = criterionKeys.map((key) => {
      const verdicts: Record<string, CriterionVerdict> = {};
      const counts = new Map<CriterionVerdict, number>();
      for (const r of call.reviews) {
        const v = r.verdicts[key];
        if (!v) continue;
        verdicts[r.reviewerId] = v;
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      const n = Object.keys(verdicts).length;
      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      const top = ranked[0];
      const split = ranked.length > 1 && ranked[1]![1] === top?.[1];
      const consensus = top && !split ? top[0] : null;
      const agreement = n ? (top?.[1] ?? 0) / n : 0;
      const ai = call.ai?.verdicts[key] ?? null;

      if (n >= 2) {
        perCriterion.set(key, [...(perCriterion.get(key) ?? []), agreement]);
        if (consensus) {
          for (const [reviewerId, v] of Object.entries(verdicts)) {
            const s = perReviewer.get(reviewerId)!;
            s.total++;
            if (v === consensus) s.match++;
          }
        }
      }
      if (consensus && ai && n >= 1) {
        aiTotal++;
        if (ai === consensus) aiMatch++;
      }
      return { key, verdicts, consensus, agreement: round(agreement), ai };
    });

    const multi = criteria.filter((c) => Object.keys(c.verdicts).length >= 2);
    const agreement = mean(multi.map((c) => c.agreement));
    return {
      callId: call.callId,
      criteria,
      agreement: agreement == null ? null : round(agreement),
      meanPct: groupMean == null ? null : round(groupMean, 1),
      minPct: pcts.length ? Math.min(...pcts) : null,
      maxPct: pcts.length ? Math.max(...pcts) : null,
      aiPct: call.ai?.pct ?? null,
    };
  });

  const overall = mean(
    callResults.flatMap((c) => (c.agreement == null ? [] : [c.agreement])),
  );
  return {
    calls: callResults,
    agreement: overall == null ? null : round(overall),
    reviewers: [...perReviewer.entries()].map(([reviewerId, s]) => {
      const d = mean(s.diffs);
      return {
        reviewerId,
        agreement: s.total ? round(s.match / s.total) : null,
        avgDiff: d == null ? null : round(d, 1),
        scored: s.scored,
      };
    }),
    aiAgreement: aiTotal ? round(aiMatch / aiTotal) : null,
    hardest: [...perCriterion.entries()]
      .map(([key, xs]) => ({ key, agreement: round(mean(xs)!) }))
      .filter((c) => c.agreement < 1)
      .sort((a, b) => a.agreement - b.agreement)
      .slice(0, 5),
  };
}
