import { delta, num } from "./period";
import {
  areaScores,
  isPerformanceArea,
  metPct,
  misses,
  type AreaScore,
  type CriterionStats,
} from "@/lib/performance/profile";

/**
 * The Quality Overview's figures, worked out from the database functions' rows. Pure and
 * client-safe, so the dashboard, the agent profile and tests share them.
 */

type Count = number | string | null | undefined;

const DAY = 86_400_000;

export type DayRange = {
  /** Local calendar days, YYYY-MM-DD: the first day and today. */
  fromDay: string;
  toDay: string;
  /** UTC bounds of those days: [from, to), and the same number of days before, [prevFrom, from). */
  from: string;
  to: string;
  prevFrom: string;
};

/**
 * A reporting period as whole local days, today included: "Last 30 days" is today and the 29 days
 * before it. These are the bounds the All calls list uses for the same from and to days, so every
 * figure counts the same calls as the list it opens.
 */
export function localDayRange(
  period: { to: string; days: number },
  utcOffsetHours: number,
): DayRange {
  const shift = utcOffsetHours * 3_600_000;
  const now = new Date(Date.parse(period.to) + shift);
  const today =
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - shift;
  const from = today - (period.days - 1) * DAY;
  const day = (t: number) => new Date(t + shift).toISOString().slice(0, 10);
  return {
    fromDay: day(from),
    toDay: day(today),
    from: new Date(from).toISOString(),
    to: new Date(today + DAY).toISOString(),
    prevFrom: new Date(from - period.days * DAY).toISOString(),
  };
}

/** The local days a chart bucket covers, kept inside the period, for the link to its calls. */
export function bucketDays(
  date: string,
  bucket: "day" | "week" | "month",
  range: Pick<DayRange, "fromDay" | "toDay">,
): { from: string; to: string } {
  const end = new Date(`${date}T00:00:00Z`);
  if (bucket === "week") end.setUTCDate(end.getUTCDate() + 6);
  if (bucket === "month") end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const last = end.toISOString().slice(0, 10);
  return {
    from: date < range.fromDay ? range.fromDay : date,
    to: last > range.toDay ? range.toDay : last,
  };
}

/** A chart point: a bucket's first day, its value, and the calls behind it. */
export type SeriesPoint = { date: string; calls: number; value: number | null };

/**
 * The average QA score and the compliance rate in every bucket of a period, from score_trend.
 * Buckets with nothing audited stay empty, so the charts show gaps rather than zeros.
 */
export function trendPoints(
  rows:
    | {
        bucket: string;
        calls: Count;
        score_sum: Count;
        checked_calls: Count;
        breached_calls: Count;
      }[]
    | null
    | undefined,
  buckets: string[],
): { qa: SeriesPoint[]; compliance: SeriesPoint[] } {
  const byBucket = new Map((rows ?? []).map((t) => [t.bucket.slice(0, 10), t]));
  const qa: SeriesPoint[] = [];
  const compliance: SeriesPoint[] = [];
  for (const date of buckets) {
    const t = byBucket.get(date);
    const calls = num(t?.calls) ?? 0;
    const checked = num(t?.checked_calls) ?? 0;
    const breached = num(t?.breached_calls) ?? 0;
    qa.push({
      date,
      calls,
      value: calls ? (num(t?.score_sum) ?? 0) / calls : null,
    });
    compliance.push({
      date,
      calls: checked,
      value: checked ? (100 * (checked - breached)) / checked : null,
    });
  }
  return { qa, compliance };
}

/** The All calls table's Compliance column, for audited calls. */
export const COMPLIANCE_STATES = [
  "breach",
  "review",
  "passed",
  "unchecked",
] as const;
export type ComplianceState = (typeof COMPLIANCE_STATES)[number];

export type QualityFigures = {
  /** Calls in the period, audited or not. */
  received: number;
  /** Scored or needing review: the Audited tab. Everything below counts these calls. */
  audited: number;
  /** Average QA score over the calls with a score. */
  avgQa: number | null;
  critical: number;
  /** Calls with a compliance rule passed or failed, and with a failure that stands. */
  checked: number;
  breached: number;
  /** Checked calls with no standing failure, as the Compliance page counts them. */
  passRate: number | null;
  /** The audited calls by compliance result, as the calls table shows them. */
  mix: Record<ComplianceState, number>;
  resolution: {
    resolved: number;
    partial: number;
    unresolved: number;
    unclear: number;
  };
};

/** One row of public.quality_overview, or nothing (no calls). */
export function readFigures(
  row:
    | {
        received: Count;
        audited: Count;
        scored: Count;
        score_sum: Count;
        critical: Count;
        checked: Count;
        breached: Count;
        compliance_review: Count;
        compliance_passed: Count;
        compliance_unchecked: Count;
        resolved: Count;
        partly_resolved: Count;
        unresolved: Count;
        resolution_unclear: Count;
      }
    | null
    | undefined,
): QualityFigures {
  const n = (v: Count) => num(v) ?? 0;
  const scored = n(row?.scored);
  const checked = n(row?.checked);
  const breached = n(row?.breached);
  return {
    received: n(row?.received),
    audited: n(row?.audited),
    avgQa: scored ? n(row?.score_sum) / scored : null,
    critical: n(row?.critical),
    checked,
    breached,
    passRate: checked ? (100 * (checked - breached)) / checked : null,
    mix: {
      breach: breached,
      review: n(row?.compliance_review),
      passed: n(row?.compliance_passed),
      unchecked: n(row?.compliance_unchecked),
    },
    resolution: {
      resolved: n(row?.resolved),
      partial: n(row?.partly_resolved),
      unresolved: n(row?.unresolved),
      unclear: n(row?.resolution_unclear),
    },
  };
}

/**
 * Changes from the previous period of the same length. Null where that period had no audited
 * calls, or nothing to compare with, so a change is never shown against an empty period.
 */
export function figureChanges(cur: QualityFigures, prev: QualityFigures) {
  const had = prev.audited > 0;
  return {
    audited: had ? cur.audited - prev.audited : null,
    avgQa: had ? delta(cur.avgQa, prev.avgQa) : null,
    passRate: had ? delta(cur.passRate, prev.passRate) : null,
    critical: had ? cur.critical - prev.critical : null,
  };
}

/** Rows of public.criterion_results as criterion stats, named by `name`. */
export function toCriterionStats(
  rows:
    | {
        criterion_key: string;
        area: string | null;
        applicable: Count;
        met: Count;
        partial: Count;
        not_met: Count;
        points: Count;
        max_points: Count;
      }[]
    | null
    | undefined,
  name: (key: string) => { label: string; section: string | null },
): CriterionStats[] {
  return (rows ?? []).map((c) => ({
    key: c.criterion_key,
    ...name(c.criterion_key),
    area: isPerformanceArea(c.area) ? c.area : null,
    applicable: num(c.applicable) ?? 0,
    met: num(c.met) ?? 0,
    partial: num(c.partial) ?? 0,
    notMet: num(c.not_met) ?? 0,
    points: num(c.points) ?? 0,
    maxPoints: num(c.max_points) ?? 0,
  }));
}

export type Failure = CriterionStats & {
  /** Calls where the criterion applied but wasn't fully met. */
  misses: number;
  /** Those calls as a share of the calls where it applied. */
  share: number;
};

function asFailure(s: CriterionStats): Failure {
  const m = misses(s);
  return {
    ...s,
    misses: m,
    share: s.applicable ? (100 * m) / s.applicable : 0,
  };
}

/** The criteria missed (not met or only partly met) on the most calls. */
export function commonFailures(stats: CriterionStats[], limit = 6): Failure[] {
  return stats
    .map(asFailure)
    .filter((f) => f.misses > 0)
    .sort(
      (a, b) =>
        b.misses - a.misses ||
        b.share - a.share ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

export type AreaBreakdown = AreaScore & {
  /** The area's criteria, least often met first. */
  criteria: (Failure & { metPct: number | null })[];
};

/** Points earned in each performance area, with the criteria behind it. */
export function areaBreakdown(stats: CriterionStats[]): AreaBreakdown[] {
  return areaScores(stats).map((a) => ({
    ...a,
    criteria: stats
      .filter((s) => s.area === a.area && s.applicable > 0)
      .map((s) => ({ ...asFailure(s), metPct: metPct(s) }))
      .sort(
        (x, y) =>
          (x.metPct ?? 101) - (y.metPct ?? 101) ||
          y.applicable - x.applicable ||
          x.label.localeCompare(y.label),
      ),
  }));
}

/** A problem that keeps coming back: two or more calls in the period. */
export const RECURRING_FROM = 2;

export type Problem =
  | {
      kind: "rule";
      key: string;
      title: string;
      severity: string;
      /** Calls where the rule failed (after any review), of the calls where it was checked. */
      count: number;
      of: number;
    }
  | {
      kind: "unresolved";
      /** Calls where the customer's issue was not, or only partly, resolved. */
      count: number;
      /** Calls where the resolution could be judged. */
      of: number;
    };

/**
 * Service-quality problems that recur in the period, most calls first: compliance rules failed
 * on two or more calls, and customer issues left unresolved or only partly resolved on two or
 * more calls.
 */
export function recurringProblems(
  input: {
    rules: {
      rule_key: string;
      rule_title: string;
      severity: string;
      checked: Count;
      failed: Count;
    }[];
    figures: QualityFigures;
  },
  limit = 5,
): Problem[] {
  const out: Problem[] = [];
  for (const r of input.rules) {
    const count = num(r.failed) ?? 0;
    if (count >= RECURRING_FROM)
      out.push({
        kind: "rule",
        key: r.rule_key,
        title: r.rule_title,
        severity: r.severity,
        count,
        of: num(r.checked) ?? 0,
      });
  }
  const { resolved, partial, unresolved } = input.figures.resolution;
  if (unresolved + partial >= RECURRING_FROM)
    out.push({
      kind: "unresolved",
      count: unresolved + partial,
      of: resolved + partial + unresolved,
    });
  return out
    .sort(
      (a, b) =>
        b.count - a.count ||
        (b.of ? b.count / b.of : 0) - (a.of ? a.count / a.of : 0),
    )
    .slice(0, limit);
}

export type TeamFigures = {
  /** Null for agents without a team. */
  id: string | null;
  agents: number;
  calls: number;
  avgQa: number | null;
  /** Checked calls with no standing compliance failure. */
  compliance: number | null;
  critical: number;
};

/** Rows of public.team_performance, best average QA score first and agents without a team last. */
export function teamFigures(
  rows:
    | {
        team_id: string | null;
        agents: Count;
        calls: Count;
        score_sum: Count;
        checked_calls: Count;
        breached_calls: Count;
        critical_calls: Count;
      }[]
    | null
    | undefined,
): TeamFigures[] {
  return (rows ?? [])
    .map((r) => {
      const calls = num(r.calls) ?? 0;
      const checked = num(r.checked_calls) ?? 0;
      const breached = num(r.breached_calls) ?? 0;
      return {
        id: r.team_id,
        agents: num(r.agents) ?? 0,
        calls,
        avgQa: calls ? (num(r.score_sum) ?? 0) / calls : null,
        compliance: checked ? (100 * (checked - breached)) / checked : null,
        critical: num(r.critical_calls) ?? 0,
      };
    })
    .filter((t) => t.calls > 0)
    .sort(
      (a, b) =>
        Number(a.id == null) - Number(b.id == null) ||
        (b.avgQa ?? -1) - (a.avgQa ?? -1),
    );
}
