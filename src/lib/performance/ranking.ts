import { z } from "zod";

/**
 * How agents are compared: a weighted performance score from each call's final result, given a
 * rank only when the agent has enough audited calls. Pure and client-safe; the sums come from
 * public.agent_performance, counted the same way as the Teams and Compliance pages.
 */

export const RANKING_COMPONENTS = [
  "qa",
  "compliance",
  "resolution",
  "communication",
  "customer",
] as const;
export type RankingComponent = (typeof RANKING_COMPONENTS)[number];

export const COMPONENT_LABELS: Record<RankingComponent, string> = {
  qa: "Average QA score",
  compliance: "Compliance",
  resolution: "Problem resolution",
  communication: "Communication quality",
  customer: "Customer experience",
};

/** What each part measures, in the words the methodology panel uses. */
export const COMPONENT_HELP: Record<RankingComponent, string> = {
  qa: "The average of each call's final score, a reviewer's when the call was reviewed.",
  compliance:
    "Calls with no standing compliance breach, among calls where a compliance rule was checked.",
  resolution: "Points earned in scorecard sections tagged Problem resolution.",
  communication:
    "Points earned in scorecard sections tagged Communication and professionalism.",
  customer:
    "How the customer sounded by the end of the call: left happy counts 100, neutral 50, unhappy 0.",
};

export type Weights = Record<RankingComponent, number>;

export const DEFAULT_WEIGHTS: Weights = {
  qa: 50,
  compliance: 20,
  resolution: 15,
  communication: 10,
  customer: 5,
};
/** Audited calls an agent needs in the period before they are ranked. */
export const DEFAULT_MIN_CALLS = 5;
/** The QA score always carries at least this share, so the scorecard stays the basis. */
export const MIN_QA_WEIGHT = 30;
/** Customer mood never carries more than this: sentiment alone must not decide a rank. */
export const MAX_CUSTOMER_WEIGHT = 20;
export const MAX_MIN_CALLS = 500;

const weight = z
  .number({ message: "Enter a whole number from 0 to 100." })
  .int("Enter a whole number from 0 to 100.")
  .min(0, "Enter a whole number from 0 to 100.")
  .max(100, "Enter a whole number from 0 to 100.");

export const rankingSettingsSchema = z.object({
  weights: z
    .object({
      qa: weight,
      compliance: weight,
      resolution: weight,
      communication: weight,
      customer: weight,
    })
    .superRefine((w, ctx) => {
      const sum = RANKING_COMPONENTS.reduce((a, c) => a + w[c], 0);
      if (sum !== 100)
        ctx.addIssue({
          code: "custom",
          message: `The weights add up to ${sum}%. They need to add up to 100%.`,
        });
      if (w.qa < MIN_QA_WEIGHT)
        ctx.addIssue({
          code: "custom",
          path: ["qa"],
          message: `The average QA score needs a weight of at least ${MIN_QA_WEIGHT}%.`,
        });
      if (w.customer > MAX_CUSTOMER_WEIGHT)
        ctx.addIssue({
          code: "custom",
          path: ["customer"],
          message: `Customer experience can weigh at most ${MAX_CUSTOMER_WEIGHT}%, so customer mood never decides a rank on its own.`,
        });
    }),
  minCalls: z
    .number({ message: "Enter a whole number of calls." })
    .int("Enter a whole number of calls.")
    .min(1, "An agent needs at least 1 audited call to be ranked.")
    .max(MAX_MIN_CALLS, `Use ${MAX_MIN_CALLS} calls or fewer.`),
});
export type RankingSettings = z.infer<typeof rankingSettingsSchema>;

export const DEFAULT_RANKING: RankingSettings = {
  weights: DEFAULT_WEIGHTS,
  minCalls: DEFAULT_MIN_CALLS,
};

/** The organization's saved methodology, or the defaults when nothing usable is saved. */
export function readRankingSettings(saved: unknown): RankingSettings {
  const parsed = rankingSettingsSchema.safeParse(saved);
  return parsed.success ? parsed.data : DEFAULT_RANKING;
}

export function isDefaultRanking(s: RankingSettings): boolean {
  return (
    s.minCalls === DEFAULT_MIN_CALLS &&
    RANKING_COMPONENTS.every((c) => s.weights[c] === DEFAULT_WEIGHTS[c])
  );
}

// ---------------------------------------------------------------------------
// From sums to metrics
// ---------------------------------------------------------------------------

/** One agent's sums for a period, as public.agent_performance returns them. */
export type AgentTotals = {
  calls: number;
  scoreSum: number;
  passed: number;
  /** Calls where a compliance rule was checked (passed or failed). */
  checked: number;
  /** Checked calls with a standing breach (a reviewer's verdict replaces the AI's). */
  breached: number;
  /** Calls failed by a critical criterion or a compliance rule that fails the call. */
  critical: number;
  communicationPoints: number;
  communicationMax: number;
  resolutionPoints: number;
  resolutionMax: number;
  /** Left happy 1, neutral 0.5, unhappy 0, summed over calls with a known mood. */
  sentimentPoints: number;
  sentimentCalls: number;
  /** Calls whose final score is a reviewer's. */
  reviewed: number;
};

export const EMPTY_TOTALS: AgentTotals = {
  calls: 0,
  scoreSum: 0,
  passed: 0,
  checked: 0,
  breached: 0,
  critical: 0,
  communicationPoints: 0,
  communicationMax: 0,
  resolutionPoints: 0,
  resolutionMax: 0,
  sentimentPoints: 0,
  sentimentCalls: 0,
  reviewed: 0,
};

export function addTotals(a: AgentTotals, b: AgentTotals): AgentTotals {
  const out = { ...a };
  for (const k of Object.keys(out) as (keyof AgentTotals)[]) out[k] += b[k];
  return out;
}

/** Each figure is a 0–100 percentage, or null when nothing measured it. */
export type AgentMetrics = Record<RankingComponent, number | null> & {
  calls: number;
  passed: number;
  passRate: number | null;
  checked: number;
  breached: number;
  critical: number;
  reviewed: number;
};

const share = (n: number, d: number) => (d > 0 ? (100 * n) / d : null);

export function metricsOf(t: AgentTotals): AgentMetrics {
  return {
    calls: t.calls,
    qa: t.calls > 0 ? t.scoreSum / t.calls : null,
    compliance: share(t.checked - t.breached, t.checked),
    resolution: share(t.resolutionPoints, t.resolutionMax),
    communication: share(t.communicationPoints, t.communicationMax),
    customer: share(t.sentimentPoints, t.sentimentCalls),
    passed: t.passed,
    passRate: share(t.passed, t.calls),
    checked: t.checked,
    breached: t.breached,
    critical: t.critical,
    reviewed: t.reviewed,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------------------
// The performance score and ranks
// ---------------------------------------------------------------------------

export type ScorePart = {
  component: RankingComponent;
  /** The agent's figure for this part, 0–100. */
  value: number;
  /** The organization's weight for it. */
  weight: number;
  /** The weight it carries for this agent, after parts nothing measured are left out. */
  share: number;
  /** What it adds to the score: value × share. */
  points: number;
};

export type PerformanceScore = {
  /** 0–100 to one decimal, or null with no QA score. */
  score: number | null;
  parts: ScorePart[];
  /** Weighted parts nothing measured for this agent; their weight is spread over the rest. */
  missing: RankingComponent[];
};

/**
 * The weighted score. A part with no data (no compliance rule checked, no section tagged with
 * that area, no customer mood) is left out and the remaining weights are scaled up to 100%,
 * so an agent is not marked down for something their calls never measured.
 */
export function performanceScore(
  m: AgentMetrics,
  weights: Weights,
): PerformanceScore {
  const weighted = RANKING_COMPONENTS.filter((c) => weights[c] > 0);
  const missing = weighted.filter((c) => m[c] == null);
  if (m.qa == null) return { score: null, parts: [], missing };
  const present = weighted.filter((c) => m[c] != null);
  const total = present.reduce((a, c) => a + weights[c], 0);
  if (total <= 0) return { score: null, parts: [], missing };
  const parts = present.map((c) => {
    const value = m[c]!;
    const s = (100 * weights[c]) / total;
    return {
      component: c,
      value,
      weight: weights[c],
      share: s,
      points: (value * s) / 100,
    };
  });
  return {
    score: round1(parts.reduce((a, p) => a + p.points, 0)),
    parts,
    missing,
  };
}

export type RankInput = { id: string; name: string; metrics: AgentMetrics };

export type RankedAgent = RankInput & {
  performance: PerformanceScore;
  /** Competition rank among eligible agents (equal scores share a rank), or null. */
  rank: number | null;
  /** Enough audited calls, and a score. */
  eligible: boolean;
};

/**
 * Ranks agents with at least the minimum number of audited calls by their performance score.
 * Equal scores (to one decimal) share a rank, 1, 2, 2, 4. The list comes back ranked agents
 * first, best first, then everyone else by calls and name.
 */
export function rankAgents(
  rows: RankInput[],
  settings: RankingSettings,
): RankedAgent[] {
  const scored = rows.map((r) => {
    const performance = performanceScore(r.metrics, settings.weights);
    const eligible =
      r.metrics.calls >= settings.minCalls && performance.score != null;
    return { ...r, performance, eligible, rank: null as number | null };
  });
  const ranked = scored
    .filter((r) => r.eligible)
    .sort(
      (a, b) =>
        b.performance.score! - a.performance.score! ||
        (b.metrics.qa ?? 0) - (a.metrics.qa ?? 0) ||
        b.metrics.calls - a.metrics.calls ||
        a.name.localeCompare(b.name),
    );
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    r.rank =
      prev && prev.performance.score === r.performance.score
        ? prev.rank
        : i + 1;
  });
  const rest = scored
    .filter((r) => !r.eligible)
    .sort(
      (a, b) =>
        b.metrics.calls - a.metrics.calls || a.name.localeCompare(b.name),
    );
  return [...ranked, ...rest];
}

/** Rank by agent id, for "previous rank". */
export function rankMap(ranked: RankedAgent[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of ranked) if (r.rank != null) out.set(r.id, r.rank);
  return out;
}

// ---------------------------------------------------------------------------
// Trend and coaching status
// ---------------------------------------------------------------------------

export type Trend = "improving" | "declining" | "stable" | "unknown";
/** A change in the average QA score this large or larger counts as improving or declining. */
export const TREND_POINTS = 3;

export const TREND_LABELS: Record<Trend, string> = {
  improving: "Improving",
  declining: "Declining",
  stable: "Stable",
  unknown: "Not enough data",
};

/**
 * The change in average QA score from the previous period of the same length. Both periods
 * need the minimum number of audited calls, or the trend is unknown.
 */
export function trendOf(
  current: AgentMetrics | undefined,
  previous: AgentMetrics | undefined,
  minCalls: number,
): { trend: Trend; change: number | null } {
  if (
    !current ||
    !previous ||
    current.qa == null ||
    previous.qa == null ||
    current.calls < minCalls ||
    previous.calls < minCalls
  )
    return { trend: "unknown", change: null };
  const change = round1(current.qa - previous.qa);
  return {
    trend:
      change >= TREND_POINTS
        ? "improving"
        : change <= -TREND_POINTS
          ? "declining"
          : "stable",
    change,
  };
}

export type CoachingState =
  "needs_coaching" | "in_coaching" | "on_track" | "too_few_calls";

export const COACHING_STATE_LABELS: Record<CoachingState, string> = {
  needs_coaching: "Needs coaching",
  in_coaching: "In coaching",
  on_track: "On track",
  too_few_calls: "Too few calls",
};

/** Points below the team's average QA score that flag an agent. */
export const BELOW_GROUP_POINTS = 10;
/** Points lost since the previous period that flag an agent. */
export const FALLING_POINTS = 5;
/** A compliance score under this flags an agent. */
export const COMPLIANCE_FLOOR = 90;

/**
 * Whether an agent needs coaching, and why. A critical failure counts on any number of calls;
 * the other signals need the minimum number of audited calls. Open coaching (an open action or
 * a planned session) shows as "In coaching" whether or not anything is flagged.
 */
export function coachingStateOf(input: {
  metrics: AgentMetrics;
  /** The average QA score of the agent's team (or the organization's, without a team). */
  groupQa: number | null;
  change: number | null;
  minCalls: number;
  coachingOpen: boolean;
}): { state: CoachingState; reasons: string[] } {
  const { metrics: m, groupQa, change, minCalls, coachingOpen } = input;
  // One decimal, rounded down, so a figure just past a threshold never shows as the threshold.
  const fig = (n: number) =>
    (Math.floor(n * 10 + 1e-9) / 10).toLocaleString("en", {
      maximumFractionDigits: 1,
    });
  const reasons: string[] = [];
  const enough = m.calls >= minCalls;
  if (m.critical > 0)
    reasons.push(
      `${m.critical} critical failure${m.critical === 1 ? "" : "s"}`,
    );
  if (enough && m.passRate != null && m.passRate < 50)
    reasons.push(`Failed ${m.calls - m.passed} of ${m.calls} calls`);
  if (
    enough &&
    m.qa != null &&
    groupQa != null &&
    groupQa - m.qa >= BELOW_GROUP_POINTS
  )
    reasons.push(`${fig(groupQa - m.qa)} points below the team`);
  if (enough && change != null && change <= -FALLING_POINTS)
    reasons.push(`Down ${fig(-change)} points`);
  if (
    m.checked >= minCalls &&
    m.compliance != null &&
    m.compliance < COMPLIANCE_FLOOR
  )
    reasons.push(`Compliance at ${fig(m.compliance)}%`);
  const state: CoachingState = coachingOpen
    ? "in_coaching"
    : reasons.length
      ? "needs_coaching"
      : enough
        ? "on_track"
        : "too_few_calls";
  return { state, reasons };
}
