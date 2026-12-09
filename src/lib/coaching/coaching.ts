/** Coaching rules shared by pages and actions (client-safe, no I/O). */

export type CriterionStat = { key: string; applicable: number; met: number };

/** Fewer applicable calls than this and a criterion's rate is too noisy to coach on. */
export const MIN_SAMPLE = 3;
/** An agent needs this many scored calls before we compare them with the team. */
export const MIN_CALLS_TO_FLAG = 5;
export const MAX_FOCUS_AREAS = 5;
export const MAX_SESSION_CALLS = 10;

export function metRate(s: CriterionStat): number | null {
  return s.applicable > 0 ? Math.round((s.met / s.applicable) * 1000) / 10 : null;
}

/** The criteria an agent most often misses, worst first; only ones with enough calls. */
export function weakestCriteria(
  stats: CriterionStat[],
  n = 3,
  min = MIN_SAMPLE,
): (CriterionStat & { rate: number })[] {
  return stats
    .filter((s) => s.applicable >= min && s.met < s.applicable)
    .map((s) => ({ ...s, rate: metRate(s)! }))
    .sort((a, b) => a.rate - b.rate || b.applicable - a.applicable || a.key.localeCompare(b.key))
    .slice(0, n);
}

export type FocusState = "achieved" | "improving" | "flat" | "slipping" | "no_data";

export const FOCUS_STATE_LABEL: Record<FocusState, string> = {
  achieved: "Target reached",
  improving: "Improving",
  flat: "No change yet",
  slipping: "Slipping",
  no_data: "Not enough calls yet",
};

/**
 * How a focus area is going: the share of recent calls meeting the criterion against the
 * target, and against where the agent started. Moves under 5 points count as no change.
 */
export function focusProgress(input: {
  baseline: number | null;
  current: CriterionStat | null;
  target: number;
}): { state: FocusState; rate: number | null } {
  const { current, baseline, target } = input;
  if (!current || current.applicable < MIN_SAMPLE) return { state: "no_data", rate: null };
  const r = metRate(current)!;
  if (r >= target) return { state: "achieved", rate: r };
  if (baseline == null) return { state: "flat", rate: r };
  const change = r - baseline;
  if (change >= 5) return { state: "improving", rate: r };
  if (change <= -5) return { state: "slipping", rate: r };
  return { state: "flat", rate: r };
}

export type AgentFlag = { kind: "below_team" | "critical" | "falling"; text: string };

/** Why an agent may need coaching, from their period numbers against the team's. */
export function coachingFlags(input: {
  calls: number;
  avg: number | null;
  prevAvg: number | null;
  criticalMisses: number;
  teamAvg: number | null;
}): AgentFlag[] {
  const { calls, avg, prevAvg, criticalMisses, teamAvg } = input;
  const flags: AgentFlag[] = [];
  if (criticalMisses > 0)
    flags.push({
      kind: "critical",
      text: `${criticalMisses} critical miss${criticalMisses === 1 ? "" : "es"}`,
    });
  if (calls >= MIN_CALLS_TO_FLAG && avg != null && teamAvg != null && teamAvg - avg >= 10)
    flags.push({
      kind: "below_team",
      text: `${Math.round(teamAvg - avg)} points below the team`,
    });
  if (calls >= MIN_CALLS_TO_FLAG && avg != null && prevAvg != null && prevAvg - avg >= 5)
    flags.push({ kind: "falling", text: `Down ${Math.round(prevAvg - avg)} points` });
  return flags;
}

/** A session date (YYYY-MM-DD) as "Mon 14 Dec". */
export function sessionDate(d: string | null) {
  if (!d) return "No date set";
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
