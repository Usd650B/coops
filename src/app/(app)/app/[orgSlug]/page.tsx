import Link from "next/link";
import {
  BarChart3,
  ClipboardList,
  FileText,
  Headphones,
  PhoneCall,
  UserPlus,
} from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { pagePeriod } from "@/lib/analytics/period-server";
import {
  bucketDates,
  isPeriodKey,
  orgTimeZone,
  orgUtcOffsetHours,
} from "@/lib/analytics/period";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark } from "@/lib/analytics/scope";
import {
  COMPLIANCE_STATES,
  areaBreakdown,
  bucketDays,
  commonFailures,
  figureChanges,
  localDayRange,
  readFigures,
  recurringProblems,
  teamFigures,
  toCriterionStats,
  trendPoints,
  type ComplianceState,
} from "@/lib/analytics/overview";
import {
  callListQuery,
  parseCallListParams,
  type CallListParams,
} from "@/lib/calls/list-params";
import {
  NO_FILTERS,
  loadPerformanceBoard,
  loadPerformanceDirectory,
  parsePerformanceFilters,
} from "@/lib/performance/load";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import { FilterBar } from "@/components/app/filter-bar";
import { Panel } from "@/components/app/panel";
import { ScoreTrendChart } from "@/components/app/charts";
import { Button } from "@/components/ui/button";
import { pctText } from "./agents/performance-ui";
import {
  AgentPreview,
  CommonFailures,
  ComplianceOverview,
  EvaluationBreakdown,
  RecurringProblems,
  SetupChecklist,
  TeamTable,
  type SetupItem,
} from "./dashboard-view";

export const metadata = { title: "Quality Overview" };

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;
const fmt = (n: number) => n.toLocaleString("en");
const plural = (n: number, one: string, many = `${one}s`) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

/**
 * Quality Overview: the organization's audited calls in the reporting period, as whole local days,
 * against the same number of days before. Every figure comes from the database and opens the
 * records behind it: the All calls list with the same days and filters, or the agent pages.
 * People who see only their own calls (agents) get their own figures, without agents and teams.
 */
export default async function QualityOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const viewAll = can(role, "calls.view_all");
  const supabase = await createClient();
  const period = await pagePeriod(sp.p);
  const offset = orgUtcOffsetHours(org.country);
  const range = localDayRange(period, offset);
  const directory = viewAll ? await loadPerformanceDirectory(org.id) : null;
  const filters = directory
    ? {
        ...parsePerformanceFilters(sp, directory),
        leader: null,
        scorecard: null,
      }
    : NO_FILTERS;
  const scope = { p_department: filters.department, p_team: filters.team };
  const span = { p_org: org.id, p_from: range.from, p_to: range.to };

  const [
    nowRes,
    beforeRes,
    trendRes,
    criteriaRes,
    rulesRes,
    teamsRes,
    names,
    passMark,
    board,
  ] = await Promise.all([
    supabase.rpc("quality_overview", { ...span, ...scope }),
    supabase.rpc("quality_overview", {
      p_org: org.id,
      p_from: range.prevFrom,
      p_to: range.from,
      ...scope,
    }),
    supabase.rpc("score_trend", {
      ...span,
      ...scope,
      p_bucket: period.bucket,
    }),
    supabase.rpc("criterion_results", { ...span, ...scope }),
    supabase.rpc("compliance_summary", { ...span, ...scope }),
    viewAll ? supabase.rpc("team_performance", span) : null,
    criterionInfo(org.id),
    defaultPassMark(org.id),
    directory
      ? loadPerformanceBoard({
          orgId: org.id,
          rankingSettings: org.ranking_settings,
          range: { from: range.from, to: range.to, prevFrom: range.prevFrom },
          filters,
          directory,
        })
      : null,
  ]);
  for (const res of [nowRes, beforeRes, trendRes, criteriaRes, rulesRes])
    if (res.error) throw new Error(res.error.message);
  if (teamsRes?.error) throw new Error(teamsRes.error.message);

  const figures = readFigures(nowRes.data?.[0]);
  const changes = figureChanges(figures, readFigures(beforeRes.data?.[0]));
  const waiting = figures.received - figures.audited;
  const filtered = Boolean(filters.department || filters.team);

  // Links: the All calls list over the same local days and filters, and the agent pages.
  const base = `/app/${org.slug}`;
  const pParam = isPeriodKey(first(sp.p)) ? first(sp.p)! : null;
  const list: CallListParams = {
    ...parseCallListParams({}),
    from: range.fromDay,
    to: range.toDay,
    department: filters.department,
    team: filters.team,
  };
  const callsHref = (change: Partial<CallListParams> = {}) =>
    `${base}/calls?${callListQuery(list, change)}`;
  const agentsHref = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams();
    if (pParam) q.set("p", pParam);
    if (filters.department) q.set("department", filters.department);
    if (filters.team) q.set("team", filters.team);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    const s = q.toString();
    return `${base}/agents${s ? `?${s}` : ""}`;
  };
  const profileHref = (id: string) =>
    `${base}/agents/${id}${pParam ? `?p=${pParam}` : ""}`;
  const overviewHref = pParam ? `${base}?p=${pParam}` : base;

  const tz = orgTimeZone(org.country);
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: tz,
  });
  const dayYear = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: tz,
  });
  // [from, to): the last day shown is the one before `to`.
  const spanText = (from: string, to: string) =>
    `${day.format(new Date(from))} – ${dayYear.format(new Date(Date.parse(to) - 1))}`;
  const previousLabel = `previous ${period.days} days`;

  const header = (
    <PageHeader
      title="Quality Overview"
      description={
        viewAll
          ? "Monitor call quality, compliance and agent performance across your organization."
          : "Your audited calls: quality scores, compliance and what to work on."
      }
    />
  );
  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {directory && (
        <FilterBar
          basePath={base}
          label="Filter the overview"
          keep={{ p: pParam }}
          selects={[
            {
              name: "department",
              label: "Department",
              allLabel: "All departments",
              value: filters.department,
              options: directory.departments.map((d) => ({
                value: d.id,
                label: d.name,
              })),
            },
            {
              name: "team",
              label: "Team",
              allLabel: "All teams",
              value: filters.team,
              options: directory.teams
                .filter(
                  (t) =>
                    !filters.department ||
                    t.departmentId === filters.department,
                )
                .map((t) => ({ value: t.id, label: t.name })),
            },
          ]}
        />
      )}
      <p className="text-muted-foreground text-sm">
        <span className="text-foreground font-medium">
          {spanText(range.from, range.to)}
        </span>{" "}
        · compared with {spanText(range.prevFrom, range.from)}
        {waiting > 0 && (
          <>
            {" · "}
            <Link
              href={callsHref({ list: "waiting" })}
              className="text-brand-ink underline-offset-2 hover:underline"
            >
              {plural(waiting, "call")} waiting for audit
            </Link>
          </>
        )}
      </p>
    </div>
  );

  if (figures.audited === 0) {
    const setup = filtered ? [] : await setupItems(org.id, base, role);
    return (
      <>
        {header}
        <PageBody className="grid gap-5">
          {toolbar}
          <EmptyState
            icon={BarChart3}
            title={
              filtered
                ? "No audited calls for this selection"
                : `No audited calls in the ${period.label.toLowerCase()}`
            }
            description={
              waiting > 0
                ? `${plural(waiting, "call")} ${waiting === 1 ? "is" : "are"} waiting for audit. Quality scores, compliance and agent results appear here once calls are audited.`
                : filtered
                  ? "Nobody in this selection had a call audited in the period. Clear the filters or pick a longer period in the top bar."
                  : "Quality scores, compliance and agent results appear here once calls are audited. Upload recordings or connect your phone system to bring calls in."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {filtered && (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={overviewHref}>Clear filters</Link>
                  </Button>
                )}
                {waiting > 0 && (
                  <Button size="sm" asChild>
                    <Link href={callsHref({ list: "waiting" })}>
                      Open waiting calls
                    </Link>
                  </Button>
                )}
                {!filtered && can(role, "calls.upload") && (
                  <Button
                    size="sm"
                    variant={waiting > 0 ? "outline" : "default"}
                    asChild
                  >
                    <Link href={`${base}/calls/upload`}>Upload calls</Link>
                  </Button>
                )}
              </div>
            }
          />
          {setup.some((s) => !s.done) && <SetupChecklist items={setup} />}
          <p className="text-muted-foreground flex items-center gap-2 text-xs">
            <Headphones className="size-3.5 shrink-0" aria-hidden="true" />
            Transcripts are kept on Coops&rsquo; servers for scoring only and
            are not shown in the app.
          </p>
        </PageBody>
      </>
    );
  }

  // Figures behind the panels.
  const stats = toCriterionStats(criteriaRes.data, (key) => ({
    label: criterionLabel(names, key),
    section: names.get(key)?.section ?? null,
  }));
  const { qa } = trendPoints(
    trendRes.data,
    bucketDates({ ...period, from: range.from }, offset),
  );
  const failures = commonFailures(stats).map((f) => ({
    ...f,
    critical: names.get(f.key)?.critical ?? false,
    href: callsHref({ missed: f.key }),
  }));
  const areas = areaBreakdown(stats).map((a) => ({
    ...a,
    criteria: a.criteria.map((c) => ({
      ...c,
      href: c.misses > 0 ? callsHref({ missed: c.key }) : null,
    })),
  }));
  const problems = recurringProblems({
    rules: rulesRes.data ?? [],
    figures,
  }).map((p) => ({
    ...p,
    href:
      p.kind === "rule"
        ? callsHref({ rule: p.key })
        : callsHref({ resolution: "not_resolved" }),
  }));
  const complianceHrefs = Object.fromEntries(
    COMPLIANCE_STATES.map((s) => [s, callsHref({ compliance: s })]),
  ) as Record<ComplianceState, string>;

  const teamInfo = new Map((directory?.teams ?? []).map((t) => [t.id, t]));
  const teams = teamFigures(teamsRes?.data)
    .filter((t) => {
      // Calls without a team only belong to the whole organization's view.
      if (t.id == null) return !filtered;
      const info = teamInfo.get(t.id);
      return (
        !!info &&
        (!filters.department || info.departmentId === filters.department) &&
        (!filters.team || t.id === filters.team)
      );
    })
    .map((t) => ({
      ...t,
      name: t.id ? (teamInfo.get(t.id)?.name ?? "Team") : "No team",
      agentsHref: t.id ? agentsHref({ team: t.id }) : null,
      callsHref: t.id ? callsHref({ team: t.id }) : null,
      criticalHref:
        t.id && t.critical
          ? callsHref({ team: t.id, status: "critical" })
          : null,
    }));

  const ranked = (board?.rows ?? []).filter((r) => r.rank != null);
  const flagged = (board?.rows ?? [])
    .filter((r) => r.coaching.reasons.length > 0)
    .sort(
      (a, b) =>
        Number(b.coaching.state === "needs_coaching") -
          Number(a.coaching.state === "needs_coaching") ||
        (a.metrics.qa ?? 101) - (b.metrics.qa ?? 101),
    );
  const inScope = board ? board.rows.length + board.idle.length : 0;

  return (
    <>
      {header}
      <PageBody className="grid gap-5">
        {toolbar}

        <KpiGrid className={viewAll ? undefined : "xl:grid-cols-4"}>
          <Kpi
            label="Calls evaluated"
            value={fmt(figures.audited)}
            caption={`of ${fmt(figures.received)} received`}
            change={{ value: changes.audited, unit: "", good: "up" }}
            previousLabel={previousLabel}
            href={callsHref()}
          />
          <Kpi
            label="Average QA score"
            value={pctText(figures.avgQa)}
            caption={passMark != null ? `Pass mark ${passMark}%` : undefined}
            change={{ value: changes.avgQa, unit: "pts", good: "up" }}
            previousLabel={previousLabel}
            href={callsHref({ sort: "score", dir: "asc" })}
          />
          <Kpi
            label="Compliance pass rate"
            value={pctText(figures.passRate)}
            caption={
              figures.checked
                ? `${plural(figures.breached, "call")} failed, of ${fmt(figures.checked)} checked`
                : "No rule checked yet"
            }
            change={{ value: changes.passRate, unit: "pts", good: "up" }}
            previousLabel={previousLabel}
            href={callsHref({ compliance: "breach" })}
          />
          <Kpi
            label="Critical failures"
            value={fmt(figures.critical)}
            tone={figures.critical > 0 ? "alert" : undefined}
            caption="Calls failed on a critical criterion or rule"
            change={{ value: changes.critical, unit: "", good: "down" }}
            previousLabel={previousLabel}
            href={callsHref({ status: "critical" })}
          />
          {board && (
            <Kpi
              label="Agents evaluated"
              value={fmt(board.rows.length)}
              caption={`of ${plural(inScope, "agent")}`}
              change={{
                value:
                  board.previousAgents > 0
                    ? board.rows.length - board.previousAgents
                    : null,
                unit: "",
                good: "up",
              }}
              previousLabel={previousLabel}
              href={agentsHref()}
            />
          )}
        </KpiGrid>

        <div className="grid items-start gap-5 lg:grid-cols-3">
          <div className="grid lg:col-span-2">
            <Panel
              title="QA performance trend"
              description={`Average QA score of audited calls by ${period.bucket}. Select a point to open its calls.`}
            >
              <ScoreTrendChart
                points={qa}
                bucket={period.bucket}
                threshold={passMark}
                label={`Average QA score by ${period.bucket}`}
                measure="score"
                hrefs={qa.map((p) =>
                  p.calls > 0
                    ? callsHref(bucketDays(p.date, period.bucket, range))
                    : null,
                )}
              />
            </Panel>
          </div>
          <ComplianceOverview
            figures={figures}
            hrefs={complianceHrefs}
            pageHref={`${base}/compliance${pParam ? `?p=${pParam}` : ""}`}
          />
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <EvaluationBreakdown areas={areas} passMark={passMark} />
          {board ? (
            <AgentPreview
              top={ranked
                .slice(0, 5)
                .map((row) => ({ row, href: profileHref(row.id) }))}
              attention={flagged
                .slice(0, 5)
                .map((row) => ({ row, href: profileHref(row.id) }))}
              attentionTotal={flagged.length}
              agentsHref={agentsHref()}
              attentionHref={agentsHref({ show: "coaching" })}
              minCalls={board.settings.minCalls}
            />
          ) : (
            <CommonFailures items={failures} />
          )}
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          {board && <CommonFailures items={failures} />}
          <RecurringProblems items={problems} />
        </div>

        {teams.length > 0 && <TeamTable rows={teams} />}
      </PageBody>
    </>
  );
}

/** The setup steps an organization without audited calls still has, for people who can act. */
async function setupItems(
  orgId: string,
  base: string,
  role: Parameters<typeof can>[0],
): Promise<SetupItem[]> {
  const supabase = await createClient();
  const [
    { data: scorecard },
    { count: documents },
    { count: connections },
    { count: members },
  ] = await Promise.all([
    supabase
      .from("scorecards")
      .select("id")
      .eq("org_id", orgId)
      .eq("is_default", true)
      .eq("archived", false)
      .maybeSingle(),
    supabase
      .from("reference_documents")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("active", true),
    supabase
      .from("phone_connections")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId),
    supabase
      .from("org_members")
      .select("user_id", { count: "exact", head: true })
      .eq("org_id", orgId),
  ]);
  const items: (SetupItem & { show: boolean })[] = [
    {
      icon: ClipboardList,
      title: "Scorecard",
      body: scorecard
        ? "Default scorecard set."
        : "Upload your scorecard, or start from a template.",
      done: !!scorecard,
      href: `${base}/scorecards`,
      cta: scorecard ? "View" : "Add",
      show: true,
    },
    {
      icon: FileText,
      title: "Reference documents",
      body: documents
        ? `${plural(documents, "document")} used for scoring.`
        : "Upload policies and scripts the AI should audit against.",
      done: (documents ?? 0) > 0,
      href: `${base}/documents`,
      cta: documents ? "Manage" : "Upload",
      show: true,
    },
    {
      icon: PhoneCall,
      title: "Phone system",
      body: connections
        ? "Connected."
        : "Optional: pull calls in automatically.",
      done: (connections ?? 0) > 0,
      href: `${base}/settings/connections`,
      cta: connections ? "Manage" : "Connect",
      show: can(role, "integrations.manage"),
    },
    {
      icon: UserPlus,
      title: "Team",
      body:
        (members ?? 0) > 1
          ? `${plural(members ?? 0, "person", "people")} in the workspace.`
          : "Invite your admins and QA analysts.",
      done: (members ?? 0) > 1,
      href: `${base}/settings/members`,
      cta: "Invite",
      show: can(role, "members.manage"),
    },
  ];
  return items.filter((x) => x.show);
}
