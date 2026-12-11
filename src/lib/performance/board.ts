import {
  EMPTY_TOTALS,
  addTotals,
  coachingStateOf,
  metricsOf,
  rankAgents,
  rankMap,
  trendOf,
  type AgentMetrics,
  type AgentTotals,
  type CoachingState,
  type PerformanceScore,
  type RankingSettings,
  type Trend,
} from "./ranking";

/**
 * The agent board behind Agent performance, the leaderboard and agent profiles, worked out from
 * per-agent sums. Pure, so it is tested on its own; lib/performance/load reads the sums.
 */

export type AgentInfo = {
  id: string;
  name: string;
  externalId: string | null;
  teamId: string | null;
  team: string | null;
  departmentId: string | null;
  department: string | null;
  leader: string | null;
};

export type PerformanceRow = AgentInfo & {
  totals: AgentTotals;
  metrics: AgentMetrics;
  /** The same agent in the previous period, when they had audited calls then. */
  previous: AgentMetrics | null;
  performance: PerformanceScore;
  rank: number | null;
  eligible: boolean;
  previousRank: number | null;
  trend: Trend;
  change: number | null;
  coaching: { state: CoachingState; reasons: string[] };
};

export type PerformanceBoard = {
  settings: RankingSettings;
  /** Agents with an audited call in the period: ranked agents first, best first. */
  rows: PerformanceRow[];
  /** Agents in scope with no audited call in the period. */
  idle: AgentInfo[];
  /** Sums over every row, and over the same agents' previous period. */
  current: AgentTotals;
  previous: AgentTotals;
  /** Agents with an audited call in the previous period. */
  previousAgents: number;
};

/**
 * Ranks the agents in scope on this period's sums and compares them with the previous period's.
 * Sums for agents outside the scope are ignored, so rank is always among the agents shown.
 * "Points below the team" compares an agent with their team; agents without a team are compared
 * with everyone in scope.
 */
export function assembleBoard(input: {
  settings: RankingSettings;
  /** The agents in scope: active, and matching the filters. */
  scope: AgentInfo[];
  /** This period's sums, by agent id. */
  now: Map<string, AgentTotals>;
  /** The previous period's sums, by agent id. */
  before: Map<string, AgentTotals>;
  /** Agents with a planned coaching session or an open coaching action. */
  coachingOpen: Set<string>;
}): PerformanceBoard {
  const { settings, scope, coachingOpen } = input;
  const known = new Map(scope.map((a) => [a.id, a]));
  const inScope = (sums: Map<string, AgentTotals>) =>
    new Map([...sums].filter(([id]) => known.has(id)));
  const now = inScope(input.now);
  const before = inScope(input.before);
  const ranking = (sums: Map<string, AgentTotals>) =>
    rankAgents(
      [...sums].map(([id, t]) => ({
        id,
        name: known.get(id)!.name,
        metrics: metricsOf(t),
      })),
      settings,
    );
  const ranked = ranking(now);
  const previousRanks = rankMap(ranking(before));

  const byTeam = new Map<string, AgentTotals>();
  for (const [id, t] of now) {
    const teamId = known.get(id)!.teamId;
    if (teamId)
      byTeam.set(teamId, addTotals(byTeam.get(teamId) ?? EMPTY_TOTALS, t));
  }
  const current = [...now.values()].reduce(addTotals, EMPTY_TOTALS);
  const everyoneQa = metricsOf(current).qa;

  const rows: PerformanceRow[] = ranked.map((r) => {
    const info = known.get(r.id)!;
    const previous = before.has(r.id) ? metricsOf(before.get(r.id)!) : null;
    const { trend, change } = trendOf(
      r.metrics,
      previous ?? undefined,
      settings.minCalls,
    );
    const team = info.teamId ? byTeam.get(info.teamId) : undefined;
    return {
      ...info,
      totals: now.get(r.id)!,
      metrics: r.metrics,
      previous,
      performance: r.performance,
      rank: r.rank,
      eligible: r.eligible,
      previousRank: previousRanks.get(r.id) ?? null,
      trend,
      change,
      coaching: coachingStateOf({
        metrics: r.metrics,
        groupQa: team ? metricsOf(team).qa : everyoneQa,
        change,
        minCalls: settings.minCalls,
        coachingOpen: coachingOpen.has(r.id),
      }),
    };
  });

  return {
    settings,
    rows,
    idle: scope.filter((a) => !now.has(a.id)),
    current,
    previous: [...before.values()].reduce(addTotals, EMPTY_TOTALS),
    previousAgents: before.size,
  };
}
