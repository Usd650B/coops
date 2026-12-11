import {
  AREA_LABELS,
  PERFORMANCE_AREAS,
  type PerformanceArea,
} from "@/lib/scorecards/definition";

/**
 * Patterns in one agent's audited calls: what they keep missing, what they reliably do well and
 * how each performance area scores. Pure and client-safe.
 */

/** One criterion over the period, from public.criteria_breakdown. */
export type CriterionStats = {
  key: string;
  label: string;
  section: string | null;
  area: PerformanceArea | null;
  /** Calls where the criterion applied (not marked N/A). */
  applicable: number;
  met: number;
  partial: number;
  notMet: number;
  points: number;
  maxPoints: number;
};

/** Fewer calls than this and a criterion's rate is too noisy to call a pattern. */
export const MIN_PATTERN_CALLS = 3;
/** Met on fewer calls than this share and missed at least twice: a repeated gap. */
export const GAP_BELOW_PCT = 80;
/** Met on at least this share: a strength. */
export const STRENGTH_FROM_PCT = 90;

export function metPct(s: Pick<CriterionStats, "applicable" | "met">) {
  return s.applicable > 0 ? (100 * s.met) / s.applicable : null;
}

/** Calls where the criterion applied but wasn't fully met. */
export function misses(s: Pick<CriterionStats, "applicable" | "met">) {
  return s.applicable - s.met;
}

/** Criteria the agent keeps missing, worst first. */
export function repeatedGaps(stats: CriterionStats[], limit = 5) {
  return stats
    .filter(
      (s) =>
        s.applicable >= MIN_PATTERN_CALLS &&
        misses(s) >= 2 &&
        metPct(s)! < GAP_BELOW_PCT,
    )
    .sort(
      (a, b) =>
        metPct(a)! - metPct(b)! ||
        misses(b) - misses(a) ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

/** Criteria the agent reliably meets, best first. */
export function strongPoints(stats: CriterionStats[], limit = 5) {
  return stats
    .filter(
      (s) =>
        s.applicable >= MIN_PATTERN_CALLS && metPct(s)! >= STRENGTH_FROM_PCT,
    )
    .sort(
      (a, b) =>
        metPct(b)! - metPct(a)! ||
        b.applicable - a.applicable ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

export type AreaScore = {
  area: PerformanceArea;
  label: string;
  points: number;
  maxPoints: number;
  pct: number;
};

/** Points earned in each performance area, in the scorecard's order; only areas measured. */
export function areaScores(stats: CriterionStats[]): AreaScore[] {
  const sums = new Map<PerformanceArea, { points: number; max: number }>();
  for (const s of stats) {
    if (!s.area || s.maxPoints <= 0) continue;
    const cur = sums.get(s.area) ?? { points: 0, max: 0 };
    cur.points += s.points;
    cur.max += s.maxPoints;
    sums.set(s.area, cur);
  }
  return PERFORMANCE_AREAS.flatMap((area) => {
    const v = sums.get(area);
    return v && v.max > 0
      ? [
          {
            area,
            label: AREA_LABELS[area],
            points: v.points,
            maxPoints: v.max,
            pct: (100 * v.points) / v.max,
          },
        ]
      : [];
  });
}

export type Tip = { text: string; callId: string; at: string };

/** Coaching tips from recent evaluations, newest first, each wording once. */
export function distinctTips(tips: Tip[], limit = 4): Tip[] {
  const seen = new Set<string>();
  const out: Tip[] = [];
  for (const t of [...tips].sort((a, b) => b.at.localeCompare(a.at))) {
    const key = t.text.trim().toLowerCase().replace(/\s+/g, " ");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...t, text: t.text.trim() });
    if (out.length >= limit) break;
  }
  return out;
}

export function isPerformanceArea(v: unknown): v is PerformanceArea {
  return (PERFORMANCE_AREAS as readonly unknown[]).includes(v);
}
