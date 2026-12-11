import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { num } from "@/lib/analytics/period";
import { readRankingSettings, type AgentTotals } from "./ranking";
import { assembleBoard, type AgentInfo, type PerformanceBoard } from "./board";

export type { AgentInfo, PerformanceBoard, PerformanceRow } from "./board";

/**
 * The numbers behind Agent performance, the leaderboard and agent profiles: every active agent's
 * results for a period and the one before it, ranked with the organization's methodology.
 */

export type Option = { id: string; name: string };

export type PerformanceDirectory = {
  agents: AgentInfo[];
  departments: Option[];
  teams: (Option & { departmentId: string | null })[];
  /** Team leaders, by the name on their teams. */
  leaders: string[];
  scorecards: Option[];
};

/** Active agents with their team, department and team leader, and the filter choices. */
export async function loadPerformanceDirectory(
  orgId: string,
): Promise<PerformanceDirectory> {
  const supabase = await createClient();
  const [
    { data: agents },
    { data: teams },
    { data: departments },
    { data: cards },
  ] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, external_id, team_id")
      .eq("org_id", orgId)
      .eq("archived", false)
      .order("display_name")
      .limit(2000),
    supabase
      .from("teams")
      .select("id, name, department_id, leader_name")
      .eq("org_id", orgId)
      .order("name"),
    supabase
      .from("departments")
      .select("id, name")
      .eq("org_id", orgId)
      .order("name"),
    supabase
      .from("scorecards")
      .select("id, name")
      .eq("org_id", orgId)
      .eq("archived", false)
      .order("name"),
  ]);
  const team = new Map((teams ?? []).map((t) => [t.id, t]));
  const department = new Map((departments ?? []).map((d) => [d.id, d.name]));
  return {
    agents: (agents ?? []).map((a) => {
      const t = a.team_id ? team.get(a.team_id) : undefined;
      return {
        id: a.id,
        name: a.display_name,
        externalId: a.external_id,
        teamId: t?.id ?? null,
        team: t?.name ?? null,
        departmentId: t?.department_id ?? null,
        department: t?.department_id
          ? (department.get(t.department_id) ?? null)
          : null,
        leader: t?.leader_name ?? null,
      };
    }),
    departments: (departments ?? []).map((d) => ({ id: d.id, name: d.name })),
    teams: (teams ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      departmentId: t.department_id,
    })),
    leaders: [
      ...new Set(
        (teams ?? []).flatMap((t) => (t.leader_name ? [t.leader_name] : [])),
      ),
    ].sort((a, b) => a.localeCompare(b)),
    scorecards: (cards ?? []).map((c) => ({ id: c.id, name: c.name })),
  };
}

export type PerformanceFilters = {
  department: string | null;
  team: string | null;
  leader: string | null;
  scorecard: string | null;
};

export const NO_FILTERS: PerformanceFilters = {
  department: null,
  team: null,
  leader: null,
  scorecard: null,
};

const uuid = z.string().uuid();
const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

/** Filters from the URL, keeping only choices that exist. */
export function parsePerformanceFilters(
  sp: Record<string, string | string[] | undefined>,
  dir: PerformanceDirectory,
): PerformanceFilters {
  const id = (key: string, options: Option[]) => {
    const v = first(sp[key]);
    return v && uuid.safeParse(v).success && options.some((o) => o.id === v)
      ? v
      : null;
  };
  const leader = first(sp.manager);
  return {
    department: id("department", dir.departments),
    team: id("team", dir.teams),
    leader: leader && dir.leaders.includes(leader) ? leader : null,
    scorecard: id("scorecard", dir.scorecards),
  };
}

export function inScope(a: AgentInfo, f: PerformanceFilters): boolean {
  return (
    (!f.department || a.departmentId === f.department) &&
    (!f.team || a.teamId === f.team) &&
    (!f.leader || a.leader === f.leader)
  );
}

type ResultRow = {
  agent_id: string;
  calls: number;
  score_sum: number;
  passed_calls: number;
  checked_calls: number;
  breached_calls: number;
  critical_calls: number;
  communication_points: number;
  communication_max: number;
  resolution_points: number;
  resolution_max: number;
  sentiment_points: number;
  sentiment_calls: number;
  reviewed_calls: number;
};

function toTotals(r: ResultRow): AgentTotals {
  const n = (v: number | string | null) => num(v) ?? 0;
  return {
    calls: n(r.calls),
    scoreSum: n(r.score_sum),
    passed: n(r.passed_calls),
    checked: n(r.checked_calls),
    breached: n(r.breached_calls),
    critical: n(r.critical_calls),
    communicationPoints: n(r.communication_points),
    communicationMax: n(r.communication_max),
    resolutionPoints: n(r.resolution_points),
    resolutionMax: n(r.resolution_max),
    sentimentPoints: n(r.sentiment_points),
    sentimentCalls: n(r.sentiment_calls),
    reviewed: n(r.reviewed_calls),
  };
}

/**
 * Ranks the agents in scope for [from, to) and compares them with [prevFrom, from). Archived
 * agents are left out. Rank, trend and coaching status use the organization's methodology.
 */
export async function loadPerformanceBoard(input: {
  orgId: string;
  rankingSettings: unknown;
  range: { from: string; to: string; prevFrom: string };
  filters: PerformanceFilters;
  directory: PerformanceDirectory;
}): Promise<PerformanceBoard> {
  const { orgId, range, filters, directory } = input;
  const settings = readRankingSettings(input.rankingSettings);
  const supabase = await createClient();
  const args = {
    p_org: orgId,
    p_department: filters.department,
    p_team: filters.team,
    p_leader: filters.leader,
    p_scorecard: filters.scorecard,
  };
  const [{ data: cur }, { data: prev }, { data: actions }, { data: sessions }] =
    await Promise.all([
      supabase.rpc("agent_results", {
        ...args,
        p_from: range.from,
        p_to: range.to,
      }),
      supabase.rpc("agent_results", {
        ...args,
        p_from: range.prevFrom,
        p_to: range.from,
      }),
      supabase
        .from("coaching_actions")
        .select("agent_id")
        .eq("org_id", orgId)
        .eq("status", "open")
        .limit(5000),
      supabase
        .from("coaching_sessions")
        .select("agent_id")
        .eq("org_id", orgId)
        .eq("status", "planned")
        .limit(5000),
    ]);

  const sums = (rows: ResultRow[] | null) =>
    new Map((rows ?? []).map((r) => [r.agent_id, toTotals(r)]));
  return assembleBoard({
    settings,
    scope: directory.agents.filter((a) => inScope(a, filters)),
    now: sums(cur),
    before: sums(prev),
    coachingOpen: new Set(
      [...(actions ?? []), ...(sessions ?? [])].map((r) => r.agent_id),
    ),
  });
}
