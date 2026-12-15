import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Gauge,
  ListOrdered,
  PhoneCall,
  Trophy,
  UsersRound,
} from "lucide-react";
import { metricsOf } from "@/lib/performance/ranking";
import { KpiCard, KpiStrip } from "@/components/app/kpi-strip";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { orgTimeZone, resolvePeriod } from "@/lib/analytics/period";
import {
  loadPerformanceBoard,
  loadPerformanceDirectory,
  parsePerformanceFilters,
} from "@/lib/performance/load";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { FilterBar } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Podium, RankingTable } from "./leaderboard-view";

export const metadata = { title: "Leaderboard" };

const RANGES = {
  week: { key: "7d", label: "Weekly", span: "7 days" },
  month: { key: "30d", label: "Monthly", span: "30 days" },
  quarter: { key: "90d", label: "Quarterly", span: "90 days" },
} as const;
type Range = keyof typeof RANGES;

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

export default async function LeaderboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.view_all")) redirect(`/app/${org.slug}`);
  const rangeParam = first(sp.range);
  const range: Range =
    rangeParam && rangeParam in RANGES ? (rangeParam as Range) : "month";
  const period = resolvePeriod(RANGES[range].key);
  const directory = await loadPerformanceDirectory(org.id);
  const filters = parsePerformanceFilters(sp, directory);
  const board = await loadPerformanceBoard({
    orgId: org.id,
    rankingSettings: org.ranking_settings,
    range: period,
    filters,
    directory,
  });

  const basePath = `/app/${org.slug}/leaderboard`;
  const state = {
    range: range === "month" ? null : range,
    department: filters.department,
    team: filters.team,
    manager: filters.leader,
    scorecard: filters.scorecard,
  };
  const href = (patch: Partial<typeof state>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...state, ...patch }))
      if (v) q.set(k, v);
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  // An agent's row opens their calls in the call library.
  const profileHref = (id: string) => `/app/${org.slug}/calls?agent=${id}`;
  const filtered = Boolean(
    filters.department || filters.team || filters.leader || filters.scorecard,
  );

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
  const spanText = (from: string, to: string) =>
    `${day.format(new Date(from))} – ${dayYear.format(new Date(to))}`;

  const ranked = board.rows.filter((r) => r.eligible);
  const { settings } = board;
  const floor = metricsOf(board.current);
  const floorPrev = metricsOf(board.previous);
  const top = ranked[0];
  const pctOf = (v: number | null) =>
    v == null
      ? "—"
      : `${v.toLocaleString("en", { maximumFractionDigits: 1 })}%`;

  return (
    <>
      <PageHeader
        title="Agent leaderboard"
        description="Agents ranked automatically on their audited calls."
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              className="hidden sm:inline-flex"
              asChild
            >
              <Link href={`/app/${org.slug}/reports`}>
                QA reports <ArrowRight />
              </Link>
            </Button>
            <nav
              aria-label="Ranking period"
              className="bg-muted inline-flex rounded-lg p-0.5"
            >
              {(Object.keys(RANGES) as Range[]).map((r) => (
                <Link
                  key={r}
                  href={href({ range: r === "month" ? null : r })}
                  aria-current={r === range ? "page" : undefined}
                  scroll={false}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    r === range
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {RANGES[r].label}
                </Link>
              ))}
            </nav>
          </>
        }
      />
      <PageBody className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <FilterBar
            basePath={basePath}
            label="Filter the ranking"
            keep={{ range: state.range }}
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
              {
                name: "manager",
                label: "Team leader",
                allLabel: "All team leaders",
                value: filters.leader,
                options: directory.leaders.map((l) => ({ value: l, label: l })),
              },
              {
                name: "scorecard",
                label: "Scorecard",
                allLabel: "All scorecards",
                value: filters.scorecard,
                options: directory.scorecards.map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              },
            ]}
          />
          <p className="text-muted-foreground text-sm">
            <span className="text-foreground font-medium">
              {spanText(period.from, period.to)}
            </span>
            , previous rank from {spanText(period.prevFrom, period.from)}
          </p>
        </div>

        {board.rows.length > 0 && (
          <KpiStrip>
            <KpiCard
              label="Top performer"
              value={top ? top.name : "—"}
              icon={Trophy}
              tone="pass"
              hint={
                top
                  ? `QA ${pctOf(top.metrics.qa)}, ${top.metrics.calls.toLocaleString("en")} calls`
                  : `Needs ${settings.minCalls} audited calls`
              }
              href={top ? profileHref(top.id) : undefined}
            />
            <KpiCard
              label="Floor average QA"
              value={pctOf(floor.qa)}
              icon={Gauge}
              delta={{
                value:
                  floor.qa != null && floorPrev.qa != null
                    ? Math.round((floor.qa - floorPrev.qa) * 10) / 10
                    : null,
                unit: "pts",
                good: "up",
              }}
              previousLabel={`previous ${RANGES[range].span}`}
            />
            <KpiCard
              label="Evaluated calls"
              value={floor.calls.toLocaleString("en")}
              icon={PhoneCall}
              hint={`In the last ${RANGES[range].span}`}
            />
            <KpiCard
              label="Ranked agents"
              value={`${ranked.length} of ${board.rows.length}`}
              icon={UsersRound}
              hint={`${settings.minCalls}+ audited calls to rank`}
            />
          </KpiStrip>
        )}

        {directory.agents.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="No agents yet"
            description="Add the people who take calls. Once their calls are audited, they are ranked here."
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
        ) : board.rows.length === 0 ? (
          <EmptyState
            icon={ListOrdered}
            title={
              filtered
                ? "No audited calls for this selection"
                : `No audited calls in the last ${RANGES[range].span}`
            }
            description={
              filtered
                ? "Nobody in this selection had an audited call in the period. Clear the filters or pick a longer period."
                : "The ranking fills in as calls are audited. Pick a longer period to look further back."
            }
            action={
              filtered ? (
                <Button size="sm" variant="outline" asChild>
                  <Link
                    href={href({
                      department: null,
                      team: null,
                      manager: null,
                      scorecard: null,
                    })}
                  >
                    Clear filters
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {ranked.length > 0 ? (
              <Podium rows={ranked.slice(0, 3)} profileHref={profileHref} />
            ) : (
              <p className="bg-card text-muted-foreground rounded-lg border px-4 py-3 text-sm">
                Nobody is ranked yet: an agent needs {settings.minCalls} audited
                call{settings.minCalls === 1 ? "" : "s"} in the period. Everyone
                with fewer is listed below as Insufficient data.
              </p>
            )}
            <RankingTable
              rows={board.rows}
              settings={settings}
              profileHref={profileHref}
            />
          </>
        )}
      </PageBody>
    </>
  );
}
