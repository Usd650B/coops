import Link from "next/link";
import { redirect } from "next/navigation";
import { Gauge, UsersRound } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { pagePeriod } from "@/lib/analytics/period-server";
import { delta, isPeriodKey } from "@/lib/analytics/period";
import {
  loadPerformanceBoard,
  loadPerformanceDirectory,
  parsePerformanceFilters,
} from "@/lib/performance/load";
import { TREND_POINTS, metricsOf } from "@/lib/performance/ranking";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import { FilterBar } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";
import { pctText } from "./performance-ui";
import {
  AgentsTable,
  DEFAULT_DIR,
  SORTS,
  sortRows,
  type Dir,
  type Sort,
} from "./agents-view";

export const metadata = { title: "Agent performance" };

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

export default async function AgentPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.view_all")) redirect(`/app/${org.slug}`);
  const period = await pagePeriod(sp.p);
  const directory = await loadPerformanceDirectory(org.id);
  const filters = {
    ...parsePerformanceFilters(sp, directory),
    scorecard: null,
  };
  const board = await loadPerformanceBoard({
    orgId: org.id,
    rankingSettings: org.ranking_settings,
    range: period,
    filters,
    directory,
  });

  const basePath = `/app/${org.slug}/agents`;
  const pParam = isPeriodKey(first(sp.p)) ? first(sp.p)! : null;
  const agentParam = first(sp.agent);
  const agentId = directory.agents.some((a) => a.id === agentParam)
    ? agentParam!
    : null;
  const showParam = first(sp.show);
  const show =
    showParam === "improving" || showParam === "coaching" ? showParam : null;
  const sortParam = first(sp.sort);
  const sort: Sort = (SORTS as readonly string[]).includes(sortParam ?? "")
    ? (sortParam as Sort)
    : "rank";
  const dirParam = first(sp.dir);
  const dir: Dir =
    dirParam === "asc" || dirParam === "desc" ? dirParam : DEFAULT_DIR[sort];

  const state: Record<
    "p" | "department" | "team" | "manager" | "agent" | "show" | "sort" | "dir",
    string | null
  > = {
    p: pParam,
    department: filters.department,
    team: filters.team,
    manager: filters.leader,
    agent: agentId,
    show,
    sort: sort === "rank" ? null : sort,
    dir: dir === DEFAULT_DIR[sort] ? null : dir,
  };
  const href = (patch: Partial<typeof state>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...state, ...patch }))
      if (v) q.set(k, v);
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const profileHref = (id: string) =>
    `${basePath}/${id}${pParam ? `?p=${pParam}` : ""}`;

  const improving = board.rows.filter((r) => r.trend === "improving");
  const flagged = board.rows.filter((r) => r.coaching.reasons.length > 0);
  const inCoaching = flagged.filter(
    (r) => r.coaching.state === "in_coaching",
  ).length;
  let rows = board.rows;
  if (agentId) rows = rows.filter((r) => r.id === agentId);
  if (show === "improving") rows = rows.filter((r) => r.trend === "improving");
  if (show === "coaching")
    rows = rows.filter((r) => r.coaching.reasons.length > 0);
  rows = sortRows(rows, sort, dir);

  const now = metricsOf(board.current);
  const before = metricsOf(board.previous);
  const previousLabel = `previous ${period.days} days`;
  const filtered = Boolean(
    filters.department || filters.team || filters.leader || agentId,
  );
  const minCalls = board.settings.minCalls;
  const inScope = board.rows.length + board.idle.length;

  const filterBar = (
    <FilterBar
      basePath={basePath}
      label="Filter agents"
      keep={{
        p: state.p,
        show: state.show,
        sort: state.sort,
        dir: state.dir,
      }}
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
                !filters.department || t.departmentId === filters.department,
            )
            .map((t) => ({ value: t.id, label: t.name })),
        },
        {
          name: "manager",
          label: "Team leader",
          allLabel: "All team leaders",
          value: filters.leader,
          options: directory.leaders.map((l) => ({ value: l, label: l })),
        },
        {
          name: "agent",
          label: "Agent",
          allLabel: "All agents",
          value: agentId,
          options: directory.agents.map((a) => ({
            value: a.id,
            label: a.name,
          })),
        },
      ]}
    />
  );

  return (
    <>
      <PageHeader
        title="Agent Performance"
        description={`How each agent is doing on their audited calls, ${period.label.toLowerCase()}.`}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`/app/${org.slug}/leaderboard`}>Leaderboard</Link>
          </Button>
        }
      />
      <PageBody className="grid gap-5">
        {directory.agents.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="No agents yet"
            description="Add the people who take calls, and their audited calls will show here, agent by agent."
            action={
              can(role, "agents.manage") ? (
                <Button size="sm" asChild>
                  <Link href={`/app/${org.slug}/settings/agents`}>
                    Add agents
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {filterBar}
            <KpiGrid>
              <Kpi
                label="Agents evaluated"
                value={board.rows.length.toLocaleString("en")}
                caption={`with an audited call, of ${inScope.toLocaleString("en")} agent${inScope === 1 ? "" : "s"}`}
                change={{
                  value: board.rows.length - board.previousAgents,
                  unit: "",
                  good: "up",
                }}
                previousLabel={previousLabel}
              />
              <Kpi
                label="Average QA score"
                value={pctText(now.qa)}
                caption={`over ${board.current.calls.toLocaleString("en")} audited calls`}
                change={{
                  value: delta(now.qa, before.qa),
                  unit: "pts",
                  good: "up",
                }}
                previousLabel={previousLabel}
              />
              <Kpi
                label="Compliance"
                value={pctText(now.compliance)}
                caption={
                  board.current.checked
                    ? `of ${board.current.checked.toLocaleString("en")} calls with a rule checked`
                    : "No compliance rule checked yet"
                }
                change={{
                  value: delta(now.compliance, before.compliance),
                  unit: "pts",
                  good: "up",
                }}
                previousLabel={previousLabel}
              />
              <Kpi
                label="Agents improving"
                value={improving.length.toLocaleString("en")}
                caption={`Average QA score up ${TREND_POINTS} points or more from the ${previousLabel}`}
                href={
                  improving.length ? href({ show: "improving" }) : undefined
                }
              />
              <Kpi
                label="Agents requiring coaching"
                value={flagged.length.toLocaleString("en")}
                tone={flagged.length - inCoaching > 0 ? "review" : undefined}
                caption={
                  flagged.length
                    ? inCoaching
                      ? `${inCoaching} already in coaching`
                      : "None in coaching yet"
                    : "Nobody flagged by their results"
                }
                href={flagged.length ? href({ show: "coaching" }) : undefined}
              />
            </KpiGrid>

            {board.rows.length === 0 ? (
              <EmptyState
                icon={Gauge}
                title={
                  filtered
                    ? "No audited calls for this selection"
                    : "No audited calls in this period"
                }
                description={
                  filtered
                    ? "None of the agents you picked had an audited call in this period. Clear the filters or pick a longer period in the top bar."
                    : "Agent results appear here once their calls are audited. Pick a longer period in the top bar to look further back."
                }
                action={
                  filtered ? (
                    <Button size="sm" variant="outline" asChild>
                      <Link
                        href={href({
                          department: null,
                          team: null,
                          manager: null,
                          agent: null,
                          show: null,
                        })}
                      >
                        Clear filters
                      </Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/app/${org.slug}/calls`}>Go to calls</Link>
                    </Button>
                  )
                }
              />
            ) : (
              <section className="grid gap-2" aria-labelledby="agents-table">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="agents-table" className="text-sm font-medium">
                    {show === "improving"
                      ? "Agents improving"
                      : show === "coaching"
                        ? "Agents requiring coaching"
                        : "All agents"}
                    <span className="text-muted-foreground ml-2 font-normal tabular-nums">
                      {rows.length}
                    </span>
                  </h2>
                  {show && (
                    <Link
                      href={href({ show: null })}
                      className="text-sm underline-offset-4 hover:underline"
                    >
                      Show all agents
                    </Link>
                  )}
                </div>
                <AgentsTable
                  rows={rows}
                  sort={sort}
                  dir={dir}
                  sortHref={href}
                  profileHref={profileHref}
                  minCalls={minCalls}
                />
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Rank uses the leaderboard&apos;s performance score; an agent
                  needs {minCalls} audited call{minCalls === 1 ? "" : "s"} in
                  the period to be ranked. Trend compares the average QA score
                  with the {previousLabel}.{" "}
                  <Link
                    href={`/app/${org.slug}/leaderboard#methodology`}
                    className="text-foreground underline underline-offset-4"
                  >
                    How the ranking works
                  </Link>
                  {board.idle.length > 0 && (
                    <>
                      {" "}
                      · No audited calls this period:{" "}
                      {board.idle
                        .slice(0, 5)
                        .map((a) => a.name)
                        .join(", ")}
                      {board.idle.length > 5 &&
                        ` and ${board.idle.length - 5} more`}
                      .
                    </>
                  )}
                </p>
              </section>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}
