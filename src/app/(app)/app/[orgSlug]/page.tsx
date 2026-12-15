import Link from "next/link";
import { ArrowRight, FileCheck2, Upload } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import type { CallStatus } from "@/lib/supabase/database.types";
import {
  bucketDates,
  num,
  orgTimeZone,
  orgUtcOffsetHours,
  type Period,
} from "@/lib/analytics/period";
import {
  commonFailures,
  localDayRange,
  toCriterionStats,
  trendPoints,
} from "@/lib/analytics/overview";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark, reportScope } from "@/lib/analytics/scope";
import type { TierKey } from "@/lib/analytics/tiers";
import { PageBody } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { ScoreTrendChart } from "@/components/app/charts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OverviewBoard, type OverviewData } from "./overview-board";
import { RefreshButton } from "./refresh-button";

export const metadata = { title: "Overview" };

const RANGES = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: null },
] as const;

/** Calls shown in the table; the Call library lists the rest. */
const TABLE_LIMIT = 300;

/** Where calls stand in the audit pipeline right now. */
const STAGES: {
  key: string;
  label: string;
  statuses: CallStatus[];
  step: "prepare" | "audit";
}[] = [
  {
    key: "preparing",
    label: "Preparing",
    statuses: ["queued", "transcribing"],
    step: "prepare",
  },
  {
    key: "ready",
    label: "Ready to audit",
    statuses: ["transcribed"],
    step: "audit",
  },
  { key: "auditing", label: "Auditing", statuses: ["grading"], step: "audit" },
  { key: "failed", label: "Failed", statuses: ["failed"], step: "prepare" },
];

const fmt = (n: number) => n.toLocaleString("en");
const diff = (a: number | null, b: number | null) =>
  a == null || b == null ? null : Math.round((a - b) * 10) / 10;

/**
 * Overview: the QA command centre for a period. Headline cards, the score trend, the quality,
 * sentiment and language mix, top agents and recurring gaps, and the audited calls with a quick
 * inspector. Row-level security limits agents to their own calls.
 */
export default async function OverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ range?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const supabase = await createClient();
  const base = `/app/${org.slug}`;
  const offset = orgUtcOffsetHours(org.country);
  const tz = orgTimeZone(org.country);
  const canUpload = can(role, "calls.upload");
  const canRun = canUpload || can(role, "reviews.score");

  const range = RANGES.find((r) => r.key === sp.range) ?? RANGES[1];
  const now = new Date().toISOString();
  const days = range.days;
  const window = days
    ? localDayRange({ to: now, days }, offset)
    : {
        from: "2000-01-01T00:00:00.000Z",
        to: new Date(Date.now() + 86_400_000).toISOString(),
        prevFrom: null,
      };
  const cur = { p_org: org.id, p_from: window.from, p_to: window.to };
  const prev = window.prevFrom
    ? { p_org: org.id, p_from: window.prevFrom, p_to: window.from }
    : null;
  const bucket: "day" | "week" | "month" =
    days == null ? "month" : days > 31 ? "week" : "day";

  const scope = await reportScope(org.id, role, user.id, undefined);
  const agentArg = scope.agentId;
  const showAgents = !scope.self;
  const none = Promise.resolve({ data: null, error: null });

  const [
    { data: sumCur },
    { data: sumPrev },
    { data: compCur },
    { data: compPrev },
    { data: mixCur },
    { data: mixPrev },
    { data: trend },
    { data: agentsRows },
    { data: criteria },
    { data: topics },
    info,
    passMark,
    stageCounts,
    { count: anyCalls },
    callsRes,
  ] = await Promise.all([
    supabase.rpc("analytics_summary", { ...cur, p_agent: agentArg }),
    prev
      ? supabase.rpc("analytics_summary", { ...prev, p_agent: agentArg })
      : none,
    supabase.rpc("compliance_overview", { ...cur, p_agent: agentArg }),
    prev
      ? supabase.rpc("compliance_overview", { ...prev, p_agent: agentArg })
      : none,
    supabase.rpc("overview_mix", { ...cur, p_agent: agentArg }),
    prev ? supabase.rpc("overview_mix", { ...prev, p_agent: agentArg }) : none,
    supabase.rpc("score_trend", {
      ...cur,
      p_bucket: bucket,
      p_agent: agentArg,
    }),
    showAgents ? supabase.rpc("analytics_agents", cur) : none,
    supabase.rpc("criterion_results", { ...cur, p_agent: agentArg }),
    supabase.rpc("analytics_topics", { ...cur, p_agent: agentArg }),
    criterionInfo(org.id),
    defaultPassMark(org.id),
    Promise.all(
      STAGES.map((s) =>
        supabase
          .from("calls")
          .select("id", { count: "exact", head: true })
          .eq("org_id", org.id)
          .in("status", s.statuses),
      ),
    ),
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id),
    supabase
      .from("calls")
      .select(
        "id, original_filename, agent_id, call_at, duration_ms, languages, status, final_evaluation_id, agent:agents(display_name)",
      )
      .eq("org_id", org.id)
      .in("status", ["scored", "needs_review"])
      .not("final_evaluation_id", "is", null)
      .gte("call_at", window.from)
      .lt("call_at", window.to)
      .order("call_at", { ascending: false })
      .limit(TABLE_LIMIT),
  ]);
  if (callsRes.error) throw new Error(callsRes.error.message);

  const calls = callsRes.data ?? [];
  const evalIds = calls
    .map((c) => c.final_evaluation_id)
    .filter((id): id is string => !!id);
  const { data: evals } = evalIds.length
    ? await supabase
        .from("evaluations")
        .select("id, score_pct, auto_failed, compliance_failed")
        .in("id", evalIds)
    : { data: [] };
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));

  // Agent names for the top-agents list.
  const agentIds = (agentsRows ?? [])
    .map((a) => a.agent_id)
    .filter((id): id is string => !!id);
  const names = new Map(scope.agents.map((a) => [a.id, a.name]));
  const missing = agentIds.filter((id) => !names.has(id));
  if (missing.length) {
    const { data } = await supabase
      .from("agents")
      .select("id, display_name")
      .in("id", missing);
    for (const a of data ?? []) names.set(a.id, a.display_name);
  }

  const s = sumCur?.[0];
  const sp0 = sumPrev?.[0];
  const audited = num(s?.calls) ?? 0;
  const avgScore = num(s?.avg_pct);
  const compliance = (
    row: { checked_calls: number; breached_calls: number } | undefined,
  ) => {
    const checked = num(row?.checked_calls) ?? 0;
    return checked
      ? Math.round(
          (1000 * (checked - (num(row?.breached_calls) ?? 0))) / checked,
        ) / 10
      : null;
  };
  const m = mixCur?.[0];
  const mp = mixPrev?.[0];
  const aht = num(m?.avg_duration_ms);
  const ahtPrev = num(mp?.avg_duration_ms);
  const languages = Array.isArray(m?.languages)
    ? (m.languages as { lang: string; calls: number }[]).map((l) => ({
        lang: String(l.lang),
        calls: Number(l.calls),
      }))
    : [];

  const stats = toCriterionStats(criteria, (k) => ({
    label: criterionLabel(info, k),
    section: info.get(k)?.section ?? null,
  }));

  const data: OverviewData = {
    orgSlug: org.slug,
    timeZone: tz,
    previousLabel: days ? `previous ${days} days` : "previous period",
    kpis: {
      avgScore,
      avgScoreDelta: prev ? diff(avgScore, num(sp0?.avg_pct)) : null,
      audited,
      auditedDelta: prev ? audited - (num(sp0?.calls) ?? 0) : null,
      compliance: compliance(compCur?.[0]),
      complianceDelta: prev
        ? diff(compliance(compCur?.[0]), compliance(compPrev?.[0]))
        : null,
      ahtMs: aht,
      ahtDeltaSeconds:
        prev && aht != null && ahtPrev != null
          ? Math.round((aht - ahtPrev) / 1000)
          : null,
    },
    tiers: {
      excellent: num(m?.excellent) ?? 0,
      good: num(m?.good) ?? 0,
      review: num(m?.review) ?? 0,
      poor: num(m?.poor) ?? 0,
    } satisfies Record<TierKey, number>,
    sentiment: {
      positive: num(m?.positive) ?? 0,
      neutral: num(m?.neutral) ?? 0,
      negative: num(m?.negative) ?? 0,
    },
    languages,
    flagged: num(m?.flagged) ?? 0,
    topAgents: (agentsRows ?? [])
      .filter((a) => a.agent_id && Number(a.calls) > 0)
      .map((a) => ({
        id: a.agent_id!,
        name: names.get(a.agent_id!) ?? "Unnamed agent",
        calls: Number(a.calls),
        avg: Number(a.avg_pct),
      }))
      .sort((a, b) => b.avg - a.avg || b.calls - a.calls)
      .slice(0, 6),
    gaps: commonFailures(stats, 5).map((g) => ({
      key: g.key,
      label: g.label,
      misses: g.misses,
      share: g.share,
    })),
    themes: (topics ?? [])
      .map((t) => ({
        label: t.label,
        calls: Number(t.calls),
        negative: Number(t.negative),
      }))
      .filter((t) => t.calls > 0)
      .slice(0, 8),
    calls: calls.map((c) => {
      const e = c.final_evaluation_id
        ? evalById.get(c.final_evaluation_id)
        : undefined;
      const score = e ? Number(e.score_pct) : null;
      const breach = !!e?.compliance_failed;
      return {
        id: c.id,
        name: c.original_filename ?? "Call",
        agentId: c.agent_id,
        // The hand-kept types don't know the calls → agents join.
        agentName:
          (c.agent as unknown as { display_name: string } | null)
            ?.display_name ?? null,
        at: c.call_at,
        durationMs: c.duration_ms,
        languages: c.languages ?? [],
        score,
        breach,
        flagged: c.status === "needs_review" || !!e?.auto_failed || breach,
      };
    }),
    capped: calls.length >= TABLE_LIMIT,
    showAgents,
  };

  // Trend points: every bucket in the range, gaps where nothing was audited.
  const trendRows = trend ?? [];
  const first = trendRows[0]?.bucket?.slice(0, 10);
  const span: Period = {
    key: "30d",
    days: days ?? 0,
    label: range.label,
    from: days ? window.from : first ? `${first}T00:00:00.000Z` : now,
    to: now,
    prevFrom: window.from,
    bucket: bucket === "month" ? "week" : bucket,
  };
  const { qa } = trendPoints(trendRows, bucketDates(span, offset, bucket));

  const stages = STAGES.map((st, k) => ({
    ...st,
    count: stageCounts[k]?.count ?? 0,
  }));
  const inPipeline = stages
    .filter((st) => st.key !== "failed")
    .reduce((a, st) => a + st.count, 0);
  const failed = stages.find((st) => st.key === "failed")?.count ?? 0;

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b px-4 pt-6 pb-4 sm:px-6 lg:px-8">
      <div className="grid min-w-0 gap-1">
        <p className="text-muted-foreground text-xs">
          Operations, {range.key === "all" ? "all time" : `last ${range.label}`}
        </p>
        <h1 className="flex items-center gap-3 font-serif text-[clamp(1.6rem,2.2vw,2rem)] leading-[1.1] tracking-[-0.035em]">
          Overview
          {inPipeline > 0 && (
            <span className="bg-brand-soft text-brand-ink inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-sans text-xs font-medium tracking-normal">
              <span className="bg-brand size-1.5 animate-pulse rounded-full" />
              {fmt(inPipeline)} in the pipeline
            </span>
          )}
        </h1>
        <p className="text-muted-foreground text-sm">
          Quality, compliance and coaching signals across audited calls.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <nav
          aria-label="Period"
          className="bg-muted inline-flex rounded-lg p-0.5"
        >
          {RANGES.map((r) => (
            <Link
              key={r.key}
              href={r.key === "30d" ? base : `${base}?range=${r.key}`}
              aria-current={r.key === range.key ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm whitespace-nowrap",
                r.key === range.key
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {r.key === "all" ? "All" : r.key}
            </Link>
          ))}
        </nav>
        <RefreshButton />
        {canUpload && (
          <Button size="sm" asChild>
            <Link href={`${base}/calls/upload`}>
              <Upload /> Audit calls
            </Link>
          </Button>
        )}
      </div>
    </div>
  );

  // A new workspace: nothing uploaded yet.
  if (!anyCalls) {
    return (
      <>
        {header}
        <PageBody>
          <div className="bg-card grid place-items-center rounded-xl border border-dashed px-6 py-16 text-center">
            <span className="bg-brand-soft text-brand-ink mb-4 grid size-11 place-items-center rounded-xl">
              <Upload className="size-5" />
            </span>
            <h2 className="font-serif text-2xl tracking-[-0.02em]">
              Audit your first calls
            </h2>
            <p className="text-muted-foreground prose-measure mt-1 text-sm">
              Upload recordings and set up the scorecard your QA team uses.
              Scores, compliance and coaching signals appear here as calls are
              audited.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {canUpload && (
                <Button asChild>
                  <Link href={`${base}/calls/upload`}>
                    <Upload /> Upload first calls
                  </Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link href={`${base}/scorecards`}>
                  <FileCheck2 /> Configure scorecard
                </Link>
              </Button>
            </div>
          </div>
        </PageBody>
      </>
    );
  }

  return (
    <>
      {header}
      <PageBody className="grid gap-4 pt-5">
        {(inPipeline > 0 || failed > 0) && (
          <div className="bg-card flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border px-4 py-2.5 text-sm">
            <span className="font-medium">Audit pipeline</span>
            {stages.map((st) =>
              st.count > 0 ? (
                <Link
                  key={st.key}
                  href={
                    canRun
                      ? `${base}/calls/upload?step=${st.step}`
                      : `${base}/calls`
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 hover:underline",
                    st.key === "failed"
                      ? "text-alert"
                      : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      st.key === "failed" ? "bg-alert" : "bg-series",
                    )}
                  />
                  {st.label}
                  <span className="text-foreground tabular-nums">
                    {fmt(st.count)}
                  </span>
                </Link>
              ) : null,
            )}
            {canRun && (
              <Link
                href={`${base}/calls/upload`}
                className="text-brand-ink ml-auto inline-flex items-center gap-1 text-sm font-medium hover:underline"
              >
                Open pipeline <ArrowRight className="size-3.5" />
              </Link>
            )}
          </div>
        )}

        {audited === 0 && range.key !== "all" && (
          <div className="bg-brand-soft/50 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm">
            <span>No call was audited in the last {range.label}.</span>
            <Button size="sm" variant="outline" asChild>
              <Link href={`${base}?range=all`}>View all time</Link>
            </Button>
          </div>
        )}

        <OverviewBoard
          data={data}
          explorer={
            <Panel
              title="QA score trend"
              description={
                audited
                  ? `Average score per ${bucket}, ${fmt(audited)} audited ${audited === 1 ? "call" : "calls"}.`
                  : "Appears once calls are audited."
              }
            >
              <ScoreTrendChart
                points={qa}
                bucket={bucket}
                threshold={passMark}
                empty="No scores in this period."
                label={`Average QA score per ${bucket}`}
              />
            </Panel>
          }
        />
      </PageBody>
    </>
  );
}
