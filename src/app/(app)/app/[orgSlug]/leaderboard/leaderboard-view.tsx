import Link from "next/link";
import type { PerformanceRow } from "@/lib/performance/load";
import {
  COMPONENT_HELP,
  COMPONENT_LABELS,
  MAX_CUSTOMER_WEIGHT,
  MIN_QA_WEIGHT,
  RANKING_COMPONENTS,
  TREND_POINTS,
  isDefaultRanking,
  type RankingSettings,
} from "@/lib/performance/ranking";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { cn } from "@/lib/utils";
import {
  AgentAvatar,
  PreviousRank,
  TrendIndicator,
  pctText,
  scoreText,
} from "../agents/performance-ui";

/** The leaderboard's podium, ranking table and methodology. The page loads the rows. */

/** The three best-ranked agents, plainly: no medals, only the order and the numbers. */
export function Podium({
  rows,
  profileHref,
}: {
  rows: PerformanceRow[];
  profileHref: (id: string) => string;
}) {
  const steps = ["sm:h-14", "sm:h-10", "sm:h-7"];
  const order = ["sm:order-2", "sm:order-1", "sm:order-3"];
  return (
    <section aria-labelledby="top-ranked">
      <h2 id="top-ranked" className="sr-only">
        Top ranked agents
      </h2>
      <ol
        className={cn(
          "grid gap-3 sm:items-end",
          rows.length === 1
            ? "sm:mx-auto sm:max-w-sm"
            : rows.length === 2
              ? "sm:mx-auto sm:max-w-2xl sm:grid-cols-2"
              : "sm:grid-cols-3",
        )}
      >
        {rows.map((r, i) => (
          <li
            key={r.id}
            className={cn("flex flex-col", rows.length === 3 && order[i])}
          >
            <div className="bg-card rounded-t-lg border border-b-0 p-4">
              <div className="flex items-center gap-3">
                <AgentAvatar
                  name={r.name}
                  className={cn(i === 0 && "bg-brand-soft text-brand-ink")}
                />
                <div className="min-w-0">
                  <Link
                    href={profileHref(r.id)}
                    className="block truncate font-medium underline-offset-4 hover:underline"
                  >
                    {r.name}
                  </Link>
                  <p className="text-muted-foreground truncate text-xs">
                    {r.team ?? "No team"}
                  </p>
                </div>
                <span className="ml-auto text-right">
                  <span className="block text-xl font-semibold tracking-tight tabular-nums">
                    {scoreText(r.performance.score)}
                  </span>
                  <span className="text-muted-foreground block text-[11px]">
                    score
                  </span>
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t pt-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">QA score</dt>
                  <dd className="font-medium tabular-nums">
                    {pctText(r.metrics.qa)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Compliance</dt>
                  <dd className="font-medium tabular-nums">
                    {pctText(r.metrics.compliance)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Calls</dt>
                  <dd className="font-medium tabular-nums">
                    {r.metrics.calls.toLocaleString("en")}
                  </dd>
                </div>
              </dl>
            </div>
            <div
              className={cn(
                "grid h-8 place-items-center rounded-b-lg border text-sm font-semibold tabular-nums",
                rows.length === 3 && steps[i],
                i === 0 ? "bg-brand-soft text-brand-ink" : "bg-muted",
              )}
            >
              <span>
                <span className="sr-only">Rank </span>
                {r.rank}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function RankingTable({
  rows,
  settings,
  profileHref,
}: {
  rows: PerformanceRow[];
  settings: RankingSettings;
  profileHref: (id: string) => string;
}) {
  const metric = (r: PerformanceRow, v: number | null) => (
    <span className={cn(!r.eligible && "text-muted-foreground")}>
      {pctText(v)}
    </span>
  );
  return (
    <section aria-labelledby="ranking" className="grid gap-2">
      <h2 id="ranking" className="text-sm font-medium">
        Ranking
        <span className="text-muted-foreground ml-2 font-normal">
          {rows.filter((r) => r.eligible).length} ranked ·{" "}
          {rows.filter((r) => !r.eligible).length} with insufficient data
        </span>
      </h2>
      <Table label="Agent ranking">
        <THead>
          <tr>
            <TH>Rank</TH>
            <TH>Agent</TH>
            <TH>Team</TH>
            <TH align="right">Score</TH>
            <TH align="right">QA score</TH>
            <TH align="right">Compliance</TH>
            <TH align="right">Resolution</TH>
            <TH align="right">Communication</TH>
            <TH align="right">Customer</TH>
            <TH align="right">Calls</TH>
            <TH>Previous rank</TH>
            <TH>Trend</TH>
          </tr>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.id}>
              <TD className="w-16 font-medium tabular-nums">
                {r.rank ?? (
                  <span className="text-muted-foreground text-xs font-normal whitespace-nowrap">
                    Insufficient data
                  </span>
                )}
              </TD>
              <TD className="whitespace-nowrap">
                <Link
                  href={profileHref(r.id)}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {r.name}
                </Link>
              </TD>
              <TD className="text-muted-foreground whitespace-nowrap">
                {r.team ?? "No team"}
              </TD>
              <TD align="right" className="font-semibold">
                {r.eligible ? scoreText(r.performance.score) : "—"}
              </TD>
              <TD align="right">{metric(r, r.metrics.qa)}</TD>
              <TD align="right">{metric(r, r.metrics.compliance)}</TD>
              <TD align="right">{metric(r, r.metrics.resolution)}</TD>
              <TD align="right">{metric(r, r.metrics.communication)}</TD>
              <TD align="right">{metric(r, r.metrics.customer)}</TD>
              <TD align="right">
                {r.metrics.calls.toLocaleString("en")}
                {!r.eligible && (
                  <span className="text-muted-foreground block text-xs whitespace-nowrap">
                    of {settings.minCalls} needed
                  </span>
                )}
              </TD>
              <TD>
                <PreviousRank rank={r.rank} previous={r.previousRank} />
              </TD>
              <TD>
                <TrendIndicator trend={r.trend} change={r.change} compact />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </section>
  );
}

export function Methodology({
  settings,
  span,
  edit,
}: {
  settings: RankingSettings;
  span: string;
  edit: React.ReactNode;
}) {
  return (
    <section
      id="methodology"
      aria-labelledby="methodology-title"
      className="bg-card scroll-mt-20 rounded-lg border"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
        <div className="grid gap-0.5">
          <h2 id="methodology-title" className="font-medium">
            How the ranking works
          </h2>
          <p className="text-muted-foreground text-sm">
            {isDefaultRanking(settings)
              ? "These are the default weights. Owners and admins can change them."
              : "Your organization has set its own weights."}
          </p>
        </div>
        {edit}
      </div>
      <div className="grid gap-6 p-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Table bare label="Ranking weights" className="rounded-md border">
          <THead>
            <tr>
              <TH>Part of the score</TH>
              <TH align="right">Weight</TH>
              <TH>What it measures</TH>
            </tr>
          </THead>
          <TBody>
            {RANKING_COMPONENTS.map((c) => (
              <tr key={c}>
                <TD className="font-medium whitespace-nowrap">
                  {COMPONENT_LABELS[c]}
                </TD>
                <TD align="right" className="font-semibold">
                  {settings.weights[c]}%
                </TD>
                <TD className="text-muted-foreground text-xs leading-relaxed">
                  {COMPONENT_HELP[c]}
                </TD>
              </tr>
            ))}
          </TBody>
        </Table>
        <ul className="text-muted-foreground grid list-disc gap-2 pl-4 text-sm leading-relaxed">
          <li>
            Only audited calls count, each with its final score: a
            reviewer&apos;s when the call was reviewed, the AI&apos;s otherwise.
          </li>
          <li>
            An agent needs {settings.minCalls} audited call
            {settings.minCalls === 1 ? "" : "s"} in the period to be ranked.
            With fewer, they are listed as Insufficient data rather than given a
            rank.
          </li>
          <li>
            When an agent&apos;s calls never measured a part (no compliance rule
            checked, no scorecard section tagged for it, no customer mood), its
            weight is shared among the other parts for that agent.
          </li>
          <li>
            Scores are percentages of each call&apos;s own scorecard. To compare
            agents on the same kind of calls, filter by department or scorecard.
          </li>
          <li>
            Equal scores share a rank. Previous rank is the rank in the {span}{" "}
            before, with the same weights. Trend is the change in average QA
            score from then: {TREND_POINTS} points or more counts as improving
            or declining.
          </li>
          <li>
            The QA score always weighs at least {MIN_QA_WEIGHT}% and customer
            experience at most {MAX_CUSTOMER_WEIGHT}%, so customer mood alone
            never decides a rank. Archived agents are not ranked.
          </li>
        </ul>
      </div>
    </section>
  );
}
