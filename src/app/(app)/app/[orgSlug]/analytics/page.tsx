import Link from "next/link";
import { BarChart3, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { bucketDates, delta, num, orgUtcOffsetHours, rate } from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark, reportScope } from "@/lib/analytics/scope";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { ReportFilters } from "@/components/app/report-filters";
import {
  ScoreTrendChart,
  ShareBar,
  VolumeChart,
} from "@/components/app/charts";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata = { title: "Analytics" };

type Summary = {
  calls: number;
  avg_pct: number | null;
  pass_rate: number | null;
  critical_misses: number;
  reviewed: number;
};

function Delta({
  value,
  unit,
  goodWhenUp = true,
  compact = false,
}: {
  value: number | null;
  unit: string;
  goodWhenUp?: boolean;
  compact?: boolean;
}) {
  if (value == null)
    return <span className="text-muted-foreground">No earlier data</span>;
  if (value === 0)
    return <span className="text-muted-foreground">No change</span>;
  const up = value > 0;
  const good = up === goodWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5",
        good ? "text-pass" : "text-alert",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{up ? "Up" : "Down"} </span>
      {Math.abs(value)}
      {unit}
      {!compact && (
        <span className="text-muted-foreground ml-1">vs previous period</span>
      )}
    </span>
  );
}

function Tile({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
      {children && <dd className="mt-1 text-xs">{children}</dd>}
    </div>
  );
}

export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ p?: string; agent?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const period = await pagePeriod(sp.p);
  const scope = await reportScope(org.id, role, user.id, sp.agent);
  const supabase = await createClient();
  const agentArg = scope.agentId ?? null;

  const header = (
    <PageHeader
      title="Analytics"
      description={
        scope.self
          ? "How your scored calls are going."
          : scope.agentName
            ? `Scores for ${scope.agentName}.`
            : "Scores across every audited call, from each call's final score (a reviewer's, where one exists)."
      }
    />
  );
  if (scope.self && !scope.agentId)
    return (
      <>
        {header}
        <PageBody>
          <EmptyState
            icon={BarChart3}
            title="Your account isn't linked to an agent yet"
            description="Ask an admin to link your login to your agent profile in Settings → Agents. Your scores will show here."
          />
        </PageBody>
      </>
    );

  const range = { p_org: org.id, p_from: period.from, p_to: period.to };
  const prevRange = {
    p_org: org.id,
    p_from: period.prevFrom,
    p_to: period.from,
  };
  const showAgents = !scope.self && !scope.agentId;
  const [
    { data: cur },
    { data: prev },
    { data: trend },
    { data: criteria },
    { data: prevCriteria },
    agentRes,
    prevAgentRes,
    info,
    passMark,
  ] = await Promise.all([
    supabase.rpc("analytics_summary", { ...range, p_agent: agentArg }),
    supabase.rpc("analytics_summary", { ...prevRange, p_agent: agentArg }),
    supabase.rpc("analytics_trend", {
      ...range,
      p_bucket: period.bucket,
      p_agent: agentArg,
    }),
    supabase.rpc("analytics_criteria", { ...range, p_agent: agentArg }),
    supabase.rpc("analytics_criteria", { ...prevRange, p_agent: agentArg }),
    showAgents
      ? supabase.rpc("analytics_agents", range)
      : Promise.resolve({ data: [] }),
    showAgents
      ? supabase.rpc("analytics_agents", prevRange)
      : Promise.resolve({ data: [] }),
    criterionInfo(org.id),
    defaultPassMark(org.id),
  ]);

  const s = (cur?.[0] ?? null) as Summary | null;
  const p = (prev?.[0] ?? null) as Summary | null;
  const calls = Number(s?.calls ?? 0);
  const prevCalls = Number(p?.calls ?? 0);

  const filters = (
    <ReportFilters
      agents={scope.self ? undefined : scope.agents}
      agentId={scope.agentId}
    />
  );

  if (!calls)
    return (
      <>
        {header}
        <PageBody className="grid gap-6">
          {filters}
          <EmptyState
            icon={BarChart3}
            title={`No scored calls in the ${period.label.toLowerCase()}`}
            description={
              prevCalls
                ? "Try a longer period."
                : "Charts appear once calls have been transcribed and scored against a scorecard."
            }
          />
        </PageBody>
      </>
    );

  const avg = num(s?.avg_pct);
  const pass = num(s?.pass_rate);
  const reviewedPct = rate(Number(s?.reviewed ?? 0), calls);
  const prevReviewedPct = prevCalls
    ? rate(Number(p?.reviewed ?? 0), prevCalls)
    : null;

  // Every bucket in the period, so quiet days show as gaps rather than vanishing.
  const byBucket = new Map(
    (trend ?? []).map((t) => [String(t.bucket).slice(0, 10), t]),
  );
  const points = bucketDates(period, orgUtcOffsetHours(org.country)).map(
    (date) => {
      const t = byBucket.get(date);
      return {
        date,
        value: t ? num(t.avg_pct) : null,
        calls: t ? Number(t.calls) : 0,
      };
    },
  );

  const prevCrit = new Map(
    (prevCriteria ?? []).map((c) => [
      c.criterion_key,
      rate(Number(c.met), Number(c.applicable)),
    ]),
  );
  const critRows = (criteria ?? [])
    .map((c) => ({
      key: c.criterion_key,
      label: criterionLabel(info, c.criterion_key),
      section: info.get(c.criterion_key)?.section ?? null,
      critical: info.get(c.criterion_key)?.critical ?? false,
      applicable: Number(c.applicable),
      notMet: Number(c.not_met),
      partial: Number(c.partial),
      rate: rate(Number(c.met), Number(c.applicable)),
      prev: prevCrit.get(c.criterion_key) ?? null,
    }))
    .filter((c) => c.applicable > 0)
    .sort(
      (a, b) =>
        (a.rate ?? 101) - (b.rate ?? 101) || a.label.localeCompare(b.label),
    );

  const nameById = new Map(scope.agents.map((a) => [a.id, a.name]));
  const prevAvgByAgent = new Map(
    (prevAgentRes.data ?? []).map((a) => [a.agent_id, num(a.avg_pct)]),
  );
  const agentRows = (agentRes.data ?? [])
    .map((a) => ({
      id: a.agent_id,
      name: a.agent_id
        ? (nameById.get(a.agent_id) ?? "Archived agent")
        : "No agent matched",
      calls: Number(a.calls),
      avg: num(a.avg_pct),
      pass: num(a.pass_rate),
      critical: Number(a.critical_misses),
      change: delta(num(a.avg_pct), prevAvgByAgent.get(a.agent_id) ?? null),
    }))
    .sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.calls - a.calls);

  return (
    <>
      {header}
      <PageBody className="grid gap-6">
        {filters}

        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Scored calls" value={calls.toLocaleString("en")}>
            <Delta value={prevCalls ? calls - prevCalls : null} unit="" />
          </Tile>
          <Tile
            label="Average score"
            value={avg == null ? "—" : `${Math.round(avg)}%`}
          >
            <Delta value={delta(avg, num(p?.avg_pct))} unit=" pts" />
          </Tile>
          <Tile
            label="Pass rate"
            value={pass == null ? "—" : `${Math.round(pass)}%`}
          >
            <Delta value={delta(pass, num(p?.pass_rate))} unit=" pts" />
          </Tile>
          <Tile
            label="Critical misses"
            value={Number(s?.critical_misses ?? 0).toLocaleString("en")}
          >
            <Delta
              value={
                prevCalls
                  ? Number(s?.critical_misses ?? 0) -
                    Number(p?.critical_misses ?? 0)
                  : null
              }
              unit=""
              goodWhenUp={false}
            />
          </Tile>
        </dl>

        <section className="bg-card grid gap-4 rounded-xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-medium">
              Average score by {period.bucket === "week" ? "week" : "day"}
            </h2>
            <p className="text-muted-foreground text-xs">
              {reviewedPct
                ? `${Math.round(reviewedPct)}% checked by a reviewer${prevReviewedPct != null ? ` (was ${Math.round(prevReviewedPct)}%)` : ""}`
                : "None checked by a reviewer yet"}
            </p>
          </div>
          <ScoreTrendChart
            points={points}
            bucket={period.bucket}
            threshold={passMark}
            label={`Average score by ${period.bucket}, ${period.label.toLowerCase()}. Latest ${avg == null ? "none" : `${Math.round(avg)}% overall`}.`}
          />
          <h3 className="text-muted-foreground text-sm">Scored calls</h3>
          <VolumeChart
            points={points}
            bucket={period.bucket}
            label={`Scored calls by ${period.bucket}: ${calls} in total.`}
          />
          <details className="text-sm">
            <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
              Show as a table
            </summary>
            <div className="mt-2 max-h-72 overflow-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground bg-muted/50 sticky top-0 text-left">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">
                      {period.bucket === "week" ? "Week of" : "Day"}
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Scored calls
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Average
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y tabular-nums">
                  {points.map((pt) => (
                    <tr key={pt.date}>
                      <td className="px-3 py-1">{pt.date}</td>
                      <td className="px-3 py-1 text-right">{pt.calls}</td>
                      <td className="px-3 py-1 text-right">
                        {pt.value == null ? "—" : `${Math.round(pt.value)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section className="bg-card rounded-xl border">
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 className="font-medium">Criteria</h2>
            <p className="text-muted-foreground text-sm">
              Share of calls that fully met each criterion, most missed first.
              Calls where it didn&apos;t apply are left out.
            </p>
          </div>
          <ul className="divide-y">
            {critRows.map((c) => {
              const d = delta(c.rate, c.prev);
              return (
                <li
                  key={c.key}
                  className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,16rem)_8rem] sm:items-center sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                      {c.label}
                      {c.critical && (
                        <Badge className="bg-alert-soft text-alert">
                          Critical
                        </Badge>
                      )}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {c.section ? `${c.section} · ` : ""}
                      {[
                        c.notMet && `${c.notMet} not met`,
                        c.partial && `${c.partial} partly met`,
                      ]
                        .filter(Boolean)
                        .join(", ") || "All met"}{" "}
                      · {c.applicable} call{c.applicable === 1 ? "" : "s"}
                    </p>
                  </div>
                  <ShareBar value={c.rate} />
                  <p className="text-xs sm:text-right">
                    {d == null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <Delta value={d} unit=" pts" compact />
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        {showAgents && agentRows.length > 0 && (
          <section className="bg-card overflow-x-auto rounded-xl border">
            <div className="border-b px-4 py-3 sm:px-5">
              <h2 className="font-medium">Agents</h2>
              <p className="text-muted-foreground text-sm">
                Highest average first.
              </p>
            </div>
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Agent</th>
                  <th className="px-4 py-2.5 text-right font-medium">Calls</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Average
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Pass rate
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    Critical misses
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y tabular-nums">
                {agentRows.map((a) => (
                  <tr key={a.id ?? "none"}>
                    <td className="px-4 py-2.5 sm:px-5">
                      {a.id && can(role, "coaching.manage") ? (
                        <Link
                          href={`/app/${org.slug}/coaching/agents/${a.id}`}
                          className="font-medium underline-offset-2 hover:underline"
                        >
                          {a.name}
                        </Link>
                      ) : (
                        <span
                          className={
                            a.id ? "font-medium" : "text-muted-foreground"
                          }
                        >
                          {a.name}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">{a.calls}</td>
                    <td className="px-4 py-2.5 text-right">
                      {a.avg == null ? "—" : `${Math.round(a.avg)}%`}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {a.pass == null ? "—" : `${Math.round(a.pass)}%`}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-2.5 text-right",
                        a.critical > 0 && "text-alert",
                      )}
                    >
                      {a.critical}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs">
                      {a.change == null || a.change === 0 ? (
                        <span className="text-muted-foreground">
                          {a.change === 0 ? "No change" : "—"}
                        </span>
                      ) : (
                        <span
                          className={a.change >= 0 ? "text-pass" : "text-alert"}
                        >
                          {a.change > 0 ? "+" : a.change < 0 ? "−" : ""}
                          {Math.abs(a.change)} pts
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </PageBody>
    </>
  );
}
