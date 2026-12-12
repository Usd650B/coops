import { num } from "./period";

/**
 * The Overview's daily activity: per local day, the calls that arrived, finished preparation
 * (transcribed, speakers separated) and were audited, from the daily_activity database function.
 * Pure, so tests and the page share it.
 */

export type DayActivity = {
  /** Local day, YYYY-MM-DD. */
  day: string;
  received: number;
  prepared: number;
  audited: number;
  /** Average QA score of the calls audited that day, to one decimal; null when none was scored. */
  avgQa: number | null;
  /** Audited calls failed on a critical criterion or rule. */
  critical: number;
};

type Count = number | string | null | undefined;

export type DailyActivityRow = {
  day: string;
  received: Count;
  prepared: Count;
  audited: Count;
  scored: Count;
  score_sum: Count;
  critical: Count;
};

const n = (v: Count) => num(v) ?? 0;

export function readDailyActivity(
  rows: DailyActivityRow[] | null | undefined,
): DayActivity[] {
  return (rows ?? [])
    .map((r) => {
      const scored = n(r.scored);
      return {
        day: String(r.day).slice(0, 10),
        received: n(r.received),
        prepared: n(r.prepared),
        audited: n(r.audited),
        avgQa:
          scored > 0 ? Math.round((n(r.score_sum) / scored) * 10) / 10 : null,
        critical: n(r.critical),
      };
    })
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** An empty day, for a day the database returned nothing for. */
export function emptyDay(day: string): DayActivity {
  return {
    day,
    received: 0,
    prepared: 0,
    audited: 0,
    avgQa: null,
    critical: 0,
  };
}

/** Today and yesterday: the last two days of the series, empty when missing. */
export function todayAndYesterday(
  days: DayActivity[],
  today: string,
  yesterday: string,
): { today: DayActivity; yesterday: DayActivity } {
  const find = (d: string) => days.find((x) => x.day === d) ?? emptyDay(d);
  return { today: find(today), yesterday: find(yesterday) };
}

/** Totals over a run of days, with the average QA score weighted by audited calls scored. */
export function activityTotals(days: DayActivity[]): Omit<DayActivity, "day"> {
  let weight = 0;
  let sum = 0;
  const t = { received: 0, prepared: 0, audited: 0, critical: 0 };
  for (const d of days) {
    t.received += d.received;
    t.prepared += d.prepared;
    t.audited += d.audited;
    t.critical += d.critical;
    if (d.avgQa != null && d.audited > 0) {
      weight += d.audited;
      sum += d.avgQa * d.audited;
    }
  }
  return {
    ...t,
    avgQa: weight > 0 ? Math.round((sum / weight) * 10) / 10 : null,
  };
}
