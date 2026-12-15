import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Frown,
  Gauge,
  PhoneCall,
  ShieldCheck,
} from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { num, orgTimeZone, PERIODS, rate } from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark, reportScope } from "@/lib/analytics/scope";
import { TIER_CHIP, TIER_FILL, tierOf } from "@/lib/analytics/tiers";
import { EmptyState, PageBody } from "@/components/app/page-header";
import { ReportFilters } from "@/components/app/report-filters";
import { KpiCard, KpiStrip } from "@/components/app/kpi-strip";
import { cn } from "@/lib/utils";
import { PrintButton } from "./print-button";

export const metadata = { title: "QA reports" };

/** An agent needs this many scored calls in the period to be ranked. */
const MIN_CALLS_TO_RANK = 1;

const pctText = (v: number | null) =>
  v == null ? "—" : `${v.toLocaleString("en", { maximumFractionDigits: 1 })}%`;
const diff = (a: number | null, b: number | null) =>
  a == null || b == null ? null : Math.round((a - b) * 10) / 10;
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/**
 * QA reports: a briefing for the period that prints cleanly for a team huddle. A headline and a
 * recommended action, four figures against the previous period, who to coach and which calls to
 * open, the weakest scorecard checks, and the calls and agents behind them.
 */
export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ p?: string; agent?: string; view?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const period = await pagePeriod(sp.p);
  const scope = await reportScope(org.id, role, user.id, sp.agent);
  const supabase = await createClient();
  const agentArg = scope.agentId ?? null;
  const view = sp.view === "agents" ? "agents" : "calls";
  const range = { p_org: org.id, p_from: period.from, p_to: period.to };
  const prevRange = {
    p_org: org.id,
    p_from: period.prevFrom,
    p_to: period.from,
  };
  const base = `/app/${org.slug}`;
  const tz = orgTimeZone(org.country);
  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  });
  const dayFmt = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: tz,
  });

  const [
    { data: cur },
    { data: prev },
    { data: compCur },
    { data: compPrev },
    { data: mixCur },
    { data: mixPrev },
    agentRes,
    { data: criteria },
    info,
    passMark,
    { data: recent },
  ] = await Promise.all([
    supabase.rpc("analytics_summary", { ...range, p_agent: agentArg }),
    supabase.rpc("analytics_summary", { ...prevRange, p_agent: agentArg }),
    supabase.rpc("compliance_overview", { ...range, p_agent: agentArg }),
    supabase.rpc("compliance_overview", { ...prevRange, p_agent: agentArg }),
    supabase.rpc("overview_mix", { ...range, p_agent: agentArg }),
    supabase.rpc("overview_mix", { ...prevRange, p_agent: agentArg }),
    agentArg
      ? Promise.resolve({ data: [] })
      : supabase.rpc("analytics_agents", range),
    supabase.rpc("analytics_criteria", { ...range, p_agent: agentArg }),
    criterionInfo(org.id),
    defaultPassMark(org.id),
    (() => {
      let q = supabase
        .from("calls")
        .select(
          "id, original_filename, call_at, agent_id, status, final_evaluation_id",
        )
        .eq("org_id", org.id)
        .in("status", ["scored", "needs_review"])
        .not("final_evaluation_id", "is", null)
        .gte("call_at", period.from)
        .lt("call_at", period.to)
        .order("call_at", { ascending: false })
        .limit(200);
      if (agentArg) q = q.eq("agent_id", agentArg);
      return q;
    })(),
  ]);

  const evalIds = (recent ?? [])
    .map((c) => c.final_evaluation_id)
    .filter((v): v is string => !!v);
  const { data: evals } = evalIds.length
    ? await supabase
        .from("evaluations")
        .select(
          "id, score_pct, passed, auto_failed, compliance_failed, summary",
        )
        .in("id", evalIds)
    : { data: [] };
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));
  const nameById = new Map(scope.agents.map((a) => [a.id, a.name]));
  if (scope.agentId && scope.agentName)
    nameById.set(scope.agentId, scope.agentName);

  const s = cur?.[0];
  const sp0 = prev?.[0];
  const calls = Number(s?.calls ?? 0);
  const prevCalls = Number(sp0?.calls ?? 0);
  const avg = num(s?.avg_pct);
  const prevAvg = num(sp0?.avg_pct);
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
  const comp = compliance(compCur?.[0]);
  const compPrevV = compliance(compPrev?.[0]);
  const frustrated = (row: typeof mixCur) => {
    const m = row?.[0];
    const total =
      (num(m?.positive) ?? 0) +
      (num(m?.neutral) ?? 0) +
      (num(m?.negative) ?? 0);
    return total
      ? Math.round((1000 * (num(m?.negative) ?? 0)) / total) / 10
      : null;
  };
  const frus = frustrated(mixCur);
  const frusPrev = frustrated(mixPrev);
  const critical = Number(s?.critical_misses ?? 0);

  const periodButtons = (
    <nav
      aria-label="Report period"
      className="bg-ink inline-flex rounded-lg p-0.5 print:hidden"
    >
      {PERIODS.map((p) => {
        const q = new URLSearchParams();
        q.set("p", p.key);
        if (scope.agentId && !scope.self) q.set("agent", scope.agentId);
        if (view === "agents") q.set("view", "agents");
        return (
          <Link
            key={p.key}
            href={`?${q.toString()}`}
            scroll={false}
            aria-current={p.key === period.key ? "page" : undefined}
            className={cn(
              "rounded-md px-2.5 py-1 text-sm whitespace-nowrap",
              p.key === period.key
                ? "bg-paper text-ink"
                : "text-paper/70 hover:text-paper",
            )}
          >
            {p.label.replace("Last ", "")}
          </Link>
        );
      })}
    </nav>
  );

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b px-4 pt-6 pb-4 sm:px-6 lg:px-8 print:border-0 print:px-0">
      <div className="grid min-w-0 gap-1">
        <p className="text-muted-foreground text-xs">
          Intelligence, {period.label.toLowerCase()}
        </p>
        <h1 className="font-serif text-[clamp(1.6rem,2.2vw,2rem)] leading-[1.1] tracking-[-0.035em]">
          QA reports
        </h1>
        <p className="text-muted-foreground text-sm">
          {scope.agentName
            ? `A briefing on ${scope.agentName}'s audited calls.`
            : "A briefing on every audited call, ready to print for a team huddle."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {periodButtons}
        <ReportFilters
          agents={scope.self ? undefined : scope.agents}
          agentId={scope.agentId}
        />
        <PrintButton />
      </div>
    </div>
  );

  if (!calls)
    return (
      <>
        {header}
        <PageBody>
          <EmptyState
            icon={BarChart3}
            title={`No audited calls in the ${period.label.toLowerCase()}`}
            description="The briefing fills in once calls have been prepared and scored. Upload calls or connect your phone system to get started."
          />
        </PageBody>
      </>
    );

  const agents = (agentRes.data ?? [])
    .filter((a) => a.agent_id && Number(a.calls) >= MIN_CALLS_TO_RANK)
    .map((a) => ({
      id: a.agent_id as string,
      name: nameById.get(a.agent_id as string) ?? "Archived agent",
      calls: Number(a.calls),
      avg: num(a.avg_pct),
      pass: num(a.pass_rate),
      critical: Number(a.critical_misses),
    }))
    .sort(
      (a, b) =>
        (b.avg ?? -1) - (a.avg ?? -1) ||
        b.calls - a.calls ||
        a.name.localeCompare(b.name),
    );

  const checks = (criteria ?? [])
    .map((c) => ({
      key: c.criterion_key,
      label: criterionLabel(info, c.criterion_key),
      critical: info.get(c.criterion_key)?.critical ?? false,
      applicable: Number(c.applicable),
      rate: rate(Number(c.met), Number(c.applicable)),
    }))
    .filter((c) => c.applicable > 0)
    .sort(
      (a, b) =>
        (a.rate ?? 101) - (b.rate ?? 101) || a.label.localeCompare(b.label),
    );
  const weakest = checks.slice(0, 3);

  // Who to coach: below the pass mark (or 70% without one), or failed a critical check.
  const bar = passMark ?? 70;
  const coaching = agents
    .filter((a) => (a.avg != null && a.avg < bar) || a.critical > 0)
    .sort((a, b) => b.critical - a.critical || (a.avg ?? 0) - (b.avg ?? 0))
    .slice(0, 5)
    .map((a) => ({
      ...a,
      reason:
        a.critical > 0
          ? `${plural(a.critical, "critical failure")} in ${plural(a.calls, "call")}`
          : `Averaging ${pctText(a.avg)}, below the ${bar}% pass mark`,
    }));

  const scored = (recent ?? []).map((c) => {
    const e = c.final_evaluation_id
      ? evalById.get(c.final_evaluation_id)
      : null;
    return {
      id: c.id,
      name: c.original_filename ?? "Call",
      agent: (c.agent_id && nameById.get(c.agent_id)) || "No agent",
      at: c.call_at,
      score: e ? Number(e.score_pct) : null,
      passed: e?.passed ?? null,
      critical: !!e?.auto_failed,
      breach: !!e?.compliance_failed,
      review: c.status === "needs_review",
      summary: e?.summary ?? null,
    };
  });
  const flagged = scored
    .filter((c) => c.critical || c.breach || c.review || c.passed === false)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
    .slice(0, 5);

  // The headline: one sentence a team leader can read out.
  const avgChange = diff(avg, prevAvg);
  const headline = [
    `Average QA score was ${pctText(avg)}`,
    avgChange == null || prevCalls === 0
      ? ""
      : avgChange === 0
        ? ", level with the previous period"
        : `, ${avgChange > 0 ? "up" : "down"} ${Math.abs(avgChange)} pts on the previous period`,
    ` across ${plural(calls, "audited call")}.`,
    critical ? ` ${plural(critical, "call")} failed a critical check.` : "",
  ].join("");
  const action =
    coaching[0] && weakest[0]
      ? `Coach ${coaching[0].name} first, and review "${weakest[0].label}" with the team: it was met on ${pctText(weakest[0].rate)} of calls.`
      : weakest[0]
        ? `Review "${weakest[0].label}" with the team: it was met on ${pctText(weakest[0].rate)} of calls.`
        : "No coaching action stands out this period.";

  const tabHref = (v: "calls" | "agents") => {
    const q = new URLSearchParams();
    q.set("p", period.key);
    if (scope.agentId && !scope.self) q.set("agent", scope.agentId);
    if (v === "agents") q.set("view", "agents");
    return `?${q.toString()}`;
  };

  return (
    <>
      {header}
      <PageBody className="grid gap-4 pt-5 print:px-0">
        {/* Masthead */}
        <section className="bg-card grid gap-4 rounded-xl border p-5 sm:p-6 print:break-inside-avoid">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid gap-1">
              <p className="text-brand-ink text-sm font-medium">
                Coops QA briefing
              </p>
              <p className="text-muted-foreground text-xs">
                {dayFmt.format(new Date(period.from))} –{" "}
                {dayFmt.format(new Date(period.to))}
              </p>
            </div>
            <span className="bg-muted rounded-full px-2.5 py-1 text-xs">
              {scope.agentName ?? `${agents.length} agents compared`}
            </span>
          </div>
          <p className="prose-measure font-serif text-[clamp(1.3rem,1.8vw,1.6rem)] leading-snug tracking-[-0.02em]">
            {headline}
          </p>
          <p className="bg-brand-soft/60 text-brand-ink rounded-lg px-3 py-2 text-sm">
            <span className="font-medium">Recommended action: </span>
            {action}
          </p>
        </section>

        <KpiStrip>
          <KpiCard
            label="Average QA score"
            value={pctText(avg)}
            icon={Gauge}
            delta={{ value: avgChange, unit: "pts", good: "up" }}
            previousLabel="prior period"
          />
          <KpiCard
            label="Calls audited"
            value={calls.toLocaleString("en")}
            icon={PhoneCall}
            delta={{ value: calls - prevCalls, unit: "", good: "up" }}
            previousLabel="prior period"
          />
          <KpiCard
            label="Compliance followed"
            value={pctText(comp)}
            icon={ShieldCheck}
            tone={comp != null && comp < 90 ? "alert" : "pass"}
            delta={{ value: diff(comp, compPrevV), unit: "pts", good: "up" }}
            previousLabel="prior period"
          />
          <KpiCard
            label="Frustrated callers"
            value={pctText(frus)}
            icon={Frown}
            tone={frus != null && frus >= 20 ? "review" : undefined}
            delta={{ value: diff(frus, frusPrev), unit: "pts", good: "down" }}
            previousLabel="prior period"
          />
        </KpiStrip>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          {!agentArg && (
            <section
              aria-labelledby="coach-queue"
              className="bg-card grid gap-3 rounded-xl border p-5 print:break-inside-avoid"
            >
              <h2 id="coach-queue" className="text-[0.9375rem] font-medium">
                Priority coaching queue
              </h2>
              {coaching.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Every agent is at or above {bar}% with no critical failure.
                </p>
              ) : (
                <ul className="divide-y">
                  {coaching.map((a) => {
                    const t = tierOf(a.avg);
                    return (
                      <li
                        key={a.id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <span className="grid min-w-0 gap-0.5">
                          <Link
                            href={`${base}/calls?agent=${a.id}`}
                            className="truncate text-sm font-medium hover:underline"
                          >
                            {a.name}
                          </Link>
                          <span className="text-muted-foreground text-xs">
                            {a.reason}
                          </span>
                        </span>
                        {t && (
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                              TIER_CHIP[t],
                            )}
                          >
                            {pctText(a.avg)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <section
            aria-labelledby="flagged"
            className={cn(
              "bg-card grid gap-3 rounded-xl border p-5 print:break-inside-avoid",
              agentArg && "lg:col-span-2",
            )}
          >
            <h2 id="flagged" className="text-[0.9375rem] font-medium">
              Flagged calls to inspect
            </h2>
            {flagged.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No call failed, breached a rule or waits for review.
              </p>
            ) : (
              <ul className="divide-y">
                {flagged.map((c) => {
                  const t = tierOf(c.score);
                  return (
                    <li key={c.id}>
                      <Link
                        href={`${base}/calls/${c.id}`}
                        className="hover:bg-muted/40 -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5"
                      >
                        <span className="grid min-w-0 gap-0.5">
                          <span className="truncate text-sm font-medium">
                            {c.name}
                          </span>
                          <span className="text-muted-foreground truncate text-xs">
                            {[
                              c.agent,
                              c.critical && "critical failure",
                              c.breach && "compliance breach",
                              c.review && "needs review",
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </span>
                        {t && (
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                              TIER_CHIP[t],
                            )}
                          >
                            {pctText(c.score)}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <section
          aria-labelledby="weakest"
          className="bg-card grid gap-3 rounded-xl border p-5 print:break-inside-avoid"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="weakest" className="text-[0.9375rem] font-medium">
              Weakest scorecard checks
            </h2>
            <span className="text-muted-foreground text-xs">
              Share of calls where the check was met
            </span>
          </div>
          {weakest.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No scorecard check applied to these calls.
            </p>
          ) : (
            <ul className="grid gap-3">
              {weakest.map((c) => {
                const t = tierOf(c.rate);
                return (
                  <li
                    key={c.key}
                    className="grid grid-cols-[minmax(0,14rem)_1fr_3.5rem] items-center gap-3 text-sm"
                  >
                    <span className="truncate" title={c.label}>
                      {c.label}
                      {c.critical && (
                        <span className="text-alert ml-1 text-xs">
                          Critical
                        </span>
                      )}
                    </span>
                    <span className="bg-muted h-2 overflow-hidden rounded-full">
                      {t && (
                        <span
                          className={cn(
                            "block h-full rounded-full",
                            TIER_FILL[t],
                          )}
                          style={{ width: `${Math.max(2, c.rate ?? 0)}%` }}
                        />
                      )}
                    </span>
                    <span className="text-right tabular-nums">
                      {pctText(c.rate)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="bg-card min-w-0 overflow-hidden rounded-xl border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <nav
              aria-label="Detail"
              className="bg-muted inline-flex rounded-lg p-0.5 print:hidden"
            >
              {(
                [
                  ["calls", "Calls"],
                  ...(agentArg ? [] : [["agents", "Agents"]]),
                ] as ["calls" | "agents", string][]
              ).map(([k, label]) => (
                <Link
                  key={k}
                  href={tabHref(k)}
                  scroll={false}
                  aria-current={view === k ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm",
                    view === k
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </Link>
              ))}
            </nav>
            <Link
              href={`${base}/calls`}
              className="text-brand-ink inline-flex items-center gap-1 text-sm font-medium hover:underline print:hidden"
            >
              Call library <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            {view === "agents" && !agentArg ? (
              <table className="w-full text-[0.8125rem]">
                <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">#</th>
                    <th className="px-3 py-2.5 font-medium">Agent</th>
                    <th className="px-3 py-2.5 font-medium">Average score</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                      Pass rate
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Calls
                    </th>
                    <th className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
                      Critical fails
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {agents.map((a, i) => {
                    const t = tierOf(a.avg);
                    return (
                      <tr key={a.id}>
                        <td className="text-muted-foreground px-4 py-2.5 tabular-nums">
                          {i + 1}
                        </td>
                        <td className="px-3 py-2.5">
                          <Link
                            href={`?p=${period.key}&agent=${a.id}`}
                            className="font-medium hover:underline"
                          >
                            {a.name}
                          </Link>
                        </td>
                        <td className="min-w-40 px-3 py-2.5">
                          <span className="flex items-center gap-2">
                            <span className="bg-muted h-[5px] flex-1 overflow-hidden rounded-full">
                              {t && (
                                <span
                                  className={cn(
                                    "block h-full rounded-full",
                                    TIER_FILL[t],
                                  )}
                                  style={{
                                    width: `${Math.max(2, a.avg ?? 0)}%`,
                                  }}
                                />
                              )}
                            </span>
                            <span className="w-11 text-right tabular-nums">
                              {pctText(a.avg)}
                            </span>
                          </span>
                        </td>
                        <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">
                          {pctText(a.pass)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {a.calls}
                        </td>
                        <td
                          className={cn(
                            "hidden px-4 py-2.5 text-right tabular-nums md:table-cell",
                            a.critical > 0 && "text-alert font-medium",
                          )}
                        >
                          {a.critical}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-[0.8125rem]">
                <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Call</th>
                    <th className="hidden px-3 py-2.5 font-medium md:table-cell">
                      Date
                    </th>
                    <th className="px-3 py-2.5 font-medium">Score</th>
                    <th className="hidden px-4 py-2.5 font-medium lg:table-cell">
                      Summary
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {scored.slice(0, 25).map((c) => {
                    const t = tierOf(c.score);
                    return (
                      <tr key={c.id}>
                        <td className="max-w-0 min-w-48 px-4 py-2.5">
                          <Link
                            href={`${base}/calls/${c.id}`}
                            className="block truncate font-medium hover:underline"
                          >
                            {c.name}
                          </Link>
                          <span className="text-muted-foreground block truncate text-xs">
                            {c.agent}
                          </span>
                        </td>
                        <td className="text-muted-foreground hidden px-3 py-2.5 whitespace-nowrap md:table-cell">
                          {dateFmt.format(new Date(c.at))}
                        </td>
                        <td className="px-3 py-2.5">
                          {t ? (
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                                TIER_CHIP[t],
                              )}
                            >
                              {pctText(c.score)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="text-muted-foreground hidden max-w-0 px-4 py-2.5 lg:table-cell">
                          <span className="line-clamp-2">
                            {c.summary ?? "—"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </PageBody>
    </>
  );
}
