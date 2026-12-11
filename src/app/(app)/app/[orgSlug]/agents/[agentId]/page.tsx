import { notFound, redirect } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { pagePeriod } from "@/lib/analytics/period-server";
import {
  bucketDates,
  isPeriodKey,
  num,
  orgTimeZone,
  orgUtcOffsetHours,
} from "@/lib/analytics/period";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark } from "@/lib/analytics/scope";
import {
  NO_FILTERS,
  loadPerformanceBoard,
  loadPerformanceDirectory,
} from "@/lib/performance/load";
import {
  EMPTY_TOTALS,
  metricsOf,
  performanceScore,
  trendOf,
} from "@/lib/performance/ranking";
import {
  areaScores,
  distinctTips,
  isPerformanceArea,
  repeatedGaps,
  strongPoints,
  type CriterionStats,
} from "@/lib/performance/profile";
import { PageBody } from "@/components/app/page-header";
import type { Bucket } from "@/components/app/charts";
import {
  AreaPanel,
  CoachingHistoryPanel,
  DisputesNotice,
  PatternPanels,
  ProfileHeader,
  ProfileKpis,
  RecentCallsPanel,
  RecommendationsPanel,
  ScoreBreakdown,
  TrendCharts,
} from "./profile-view";

export const metadata = { title: "Agent profile" };

const VIEWS: readonly Bucket[] = ["day", "week", "month"];

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

export default async function AgentProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; agentId: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ orgSlug, agentId }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.view_all")) redirect(`/app/${org.slug}`);
  if (!/^[0-9a-f-]{36}$/i.test(agentId)) notFound();
  const supabase = await createClient();
  const { data: agentRow } = await supabase
    .from("agents")
    .select("id, display_name, external_id, archived")
    .eq("org_id", org.id)
    .eq("id", agentId)
    .maybeSingle();
  if (!agentRow) notFound();

  const period = await pagePeriod(sp.p);
  const viewParam = first(sp.view);
  const view: Bucket = VIEWS.includes(viewParam as Bucket)
    ? (viewParam as Bucket)
    : period.bucket;
  const directory = await loadPerformanceDirectory(org.id);
  const info = directory.agents.find((a) => a.id === agentId);
  const range = { p_org: org.id, p_from: period.from, p_to: period.to };

  const [
    board,
    ownResults,
    { data: trend },
    { data: criteria },
    { data: orgCriteria },
    names,
    passMark,
    { data: recent },
    { data: tipCalls },
    { data: sessions },
    { data: actions },
    { data: disputes },
  ] = await Promise.all([
    loadPerformanceBoard({
      orgId: org.id,
      rankingSettings: org.ranking_settings,
      range: period,
      filters: NO_FILTERS,
      directory,
    }),
    // An archived agent isn't on the board; their own results still show.
    info
      ? Promise.resolve(null)
      : Promise.all([
          supabase.rpc("agent_results", { ...range, p_agent: agentId }),
          supabase.rpc("agent_results", {
            ...range,
            p_from: period.prevFrom,
            p_to: period.from,
            p_agent: agentId,
          }),
        ]),
    supabase.rpc("score_trend", { ...range, p_bucket: view, p_agent: agentId }),
    supabase.rpc("criterion_results", { ...range, p_agent: agentId }),
    supabase.rpc("criterion_results", range),
    criterionInfo(org.id),
    defaultPassMark(org.id),
    supabase.rpc("calls_page", {
      p_org: org.id,
      p_list: "audited",
      p_agent: agentId,
      p_from: period.from,
      p_to: period.to,
      p_sort: "date",
      p_desc: true,
      p_limit: 8,
    }),
    supabase
      .from("calls")
      .select("id, call_at, final_evaluation_id")
      .eq("org_id", org.id)
      .eq("agent_id", agentId)
      .not("final_evaluation_id", "is", null)
      .gte("call_at", period.from)
      .lt("call_at", period.to)
      .order("call_at", { ascending: false })
      .limit(15),
    supabase
      .from("coaching_sessions")
      .select(
        "id, status, scheduled_for, completed_at, focus_keys, agenda, outcome, created_at",
      )
      .eq("org_id", org.id)
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("coaching_actions")
      .select("id, title, status, due_on, completed_at, created_at")
      .eq("org_id", org.id)
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase.rpc("agent_open_disputes", {
      p_org: org.id,
      p_agent: agentId,
      p_limit: 100,
    }),
  ]);

  // Coaching tips on this period's audited calls.
  const evalIds = (tipCalls ?? []).flatMap((c) =>
    c.final_evaluation_id ? [c.final_evaluation_id] : [],
  );
  const { data: tipRows } = evalIds.length
    ? await supabase
        .from("evaluations")
        .select("id, call_id, coaching_tips")
        .in("id", evalIds)
    : {
        data: [] as { id: string; call_id: string; coaching_tips: string[] }[],
      };

  // The agent's numbers: from the board when active, from their own results when archived.
  const row = board.rows.find((r) => r.id === agentId) ?? null;
  const settings = board.settings;
  const toTotals = (
    rows:
      | {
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
        }[]
      | null,
  ) => {
    const r = rows?.[0];
    if (!r) return EMPTY_TOTALS;
    const n = (v: number) => num(v) ?? 0;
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
  };
  const metrics = row
    ? row.metrics
    : metricsOf(ownResults ? toTotals(ownResults[0].data) : EMPTY_TOTALS);
  const previous = row
    ? row.previous
    : ownResults
      ? metricsOf(toTotals(ownResults[1].data))
      : null;
  const performance =
    row?.performance ?? performanceScore(metrics, settings.weights);
  const { trend: trendState, change } = row
    ? { trend: row.trend, change: row.change }
    : trendOf(metrics, previous ?? undefined, settings.minCalls);
  const rankedCount = board.rows.filter((r) => r.eligible).length;

  // Patterns in the criteria.
  const stats: CriterionStats[] = (criteria ?? []).map((c) => ({
    key: c.criterion_key,
    label: criterionLabel(names, c.criterion_key),
    section: names.get(c.criterion_key)?.section ?? null,
    area: isPerformanceArea(c.area) ? c.area : null,
    applicable: num(c.applicable) ?? 0,
    met: num(c.met) ?? 0,
    partial: num(c.partial) ?? 0,
    notMet: num(c.not_met) ?? 0,
    points: num(c.points) ?? 0,
    maxPoints: num(c.max_points) ?? 0,
  }));
  const orgAreas = new Map(
    areaScores(
      (orgCriteria ?? []).map((c) => ({
        key: c.criterion_key,
        label: c.criterion_key,
        section: null,
        area: isPerformanceArea(c.area) ? c.area : null,
        applicable: num(c.applicable) ?? 0,
        met: num(c.met) ?? 0,
        partial: num(c.partial) ?? 0,
        notMet: num(c.not_met) ?? 0,
        points: num(c.points) ?? 0,
        maxPoints: num(c.max_points) ?? 0,
      })),
    ).map((a) => [a.area, a.pct]),
  );
  const areas = areaScores(stats);
  const gaps = repeatedGaps(stats);
  const strengths = strongPoints(stats);
  const callAt = new Map((tipCalls ?? []).map((c) => [c.id, c.call_at]));
  const tips = distinctTips(
    (tipRows ?? []).flatMap((e) =>
      (e.coaching_tips ?? []).map((text) => ({
        text,
        callId: e.call_id,
        at: callAt.get(e.call_id) ?? "",
      })),
    ),
  );
  const openDisputes = disputes ?? [];
  const disputeCount = num(openDisputes[0]?.total) ?? 0;
  const mine = new Set(openDisputes.map((d) => d.call_id));

  // Charts: every bucket in the period, so gaps show as gaps.
  const byBucket = new Map(
    (trend ?? []).map((t) => [t.bucket.slice(0, 10), t]),
  );
  const buckets = bucketDates(period, orgUtcOffsetHours(org.country), view);
  const qaPoints = buckets.map((date) => {
    const t = byBucket.get(date);
    const calls = num(t?.calls) ?? 0;
    return {
      date,
      calls,
      value: calls ? (num(t?.score_sum) ?? 0) / calls : null,
    };
  });
  const compliancePoints = buckets.map((date) => {
    const t = byBucket.get(date);
    const checked = num(t?.checked_calls) ?? 0;
    const breached = num(t?.breached_calls) ?? 0;
    return {
      date,
      calls: checked,
      value: checked ? (100 * (checked - breached)) / checked : null,
    };
  });

  // Links.
  const tz = orgTimeZone(org.country);
  const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const callsBase = `/app/${org.slug}/calls`;
  const callsQuery = (extra: Record<string, string> = {}) =>
    `${callsBase}?${new URLSearchParams({
      agent: agentId,
      from: localDay.format(new Date(period.from)),
      to: localDay.format(new Date(period.to)),
      ...extra,
    })}`;
  const pParam = isPeriodKey(first(sp.p)) ? first(sp.p)! : null;
  const viewHref = (b: Bucket) => {
    const q = new URLSearchParams();
    if (pParam) q.set("p", pParam);
    if (b !== period.bucket) q.set("view", b);
    const s = q.toString();
    return `/app/${org.slug}/agents/${agentId}${s ? `?${s}` : ""}`;
  };
  const name = agentRow.display_name;

  return (
    <>
      <ProfileHeader
        name={name}
        details={[
          agentRow.external_id ? `Agent ID ${agentRow.external_id}` : null,
          info?.team ?? "No team",
          info?.department ?? null,
          info?.leader ? `Team leader ${info.leader}` : null,
        ].filter((d): d is string => Boolean(d))}
        backHref={`/app/${org.slug}/agents${pParam ? `?p=${pParam}` : ""}`}
        callsHref={callsQuery()}
        leaderboardHref={`/app/${org.slug}/leaderboard`}
        position={
          agentRow.archived
            ? { kind: "archived" }
            : row?.rank != null
              ? { kind: "ranked", rank: row.rank, of: rankedCount }
              : {
                  kind: "unranked",
                  calls: metrics.calls,
                  minCalls: settings.minCalls,
                }
        }
        period={period}
        timeZone={tz}
        coaching={row?.coaching ?? null}
        calls={metrics.calls}
        reviewed={metrics.reviewed}
      />
      <PageBody className="grid gap-5">
        <DisputesNotice
          disputes={openDisputes.map((d) => ({
            id: d.id,
            callId: d.call_id,
            label: criterionLabel(names, d.criterion_key),
          }))}
          total={disputeCount}
          callsBase={callsBase}
        />
        <ProfileKpis
          metrics={metrics}
          previous={previous}
          trend={trendState}
          change={change}
          minCalls={settings.minCalls}
          previousLabel={`previous ${period.days} days`}
          callsHref={callsQuery()}
          criticalHref={callsQuery({ status: "critical" })}
        />
        <ScoreBreakdown
          performance={performance}
          eligible={row?.eligible ?? false}
          minCalls={settings.minCalls}
          methodologyHref={`/app/${org.slug}/leaderboard#methodology`}
        />
        <TrendCharts
          name={name}
          view={view}
          viewHrefs={{
            day: viewHref("day"),
            week: viewHref("week"),
            month: viewHref("month"),
          }}
          qaPoints={qaPoints}
          compliancePoints={compliancePoints}
          passMark={passMark}
        />
        <AreaPanel
          areas={areas.map((a) => ({
            ...a,
            orgPct: orgAreas.get(a.area) ?? null,
          }))}
        />
        <RecentCallsPanel
          calls={recent ?? []}
          total={metrics.calls}
          callsHref={callsQuery()}
          callsBase={callsBase}
          disputed={mine}
          timeZone={tz}
        />
        <PatternPanels
          gaps={gaps}
          strengths={strengths}
          hasData={stats.length > 0}
        />
        <div className="grid gap-5 xl:grid-cols-2">
          <RecommendationsPanel
            gaps={gaps}
            tips={tips}
            callsBase={callsBase}
            timeZone={tz}
          />
          <CoachingHistoryPanel
            name={name}
            sessions={(sessions ?? []).map((s) => ({
              id: s.id,
              status: s.status,
              when: s.completed_at ?? s.scheduled_for ?? s.created_at,
              focus: (s.focus_keys ?? []).map((k) => criterionLabel(names, k)),
              note: (s.status === "completed" ? s.outcome : s.agenda) || null,
            }))}
            actions={(actions ?? []).map((a) => ({
              id: a.id,
              title: a.title,
              status: a.status,
              dueOn: a.due_on,
              completedAt: a.completed_at,
            }))}
            timeZone={tz}
          />
        </div>
      </PageBody>
    </>
  );
}
