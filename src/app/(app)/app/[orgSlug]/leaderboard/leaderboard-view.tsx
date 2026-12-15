import Link from "next/link";
import type { PerformanceRow } from "@/lib/performance/load";
import type { RankingSettings } from "@/lib/performance/ranking";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { cn } from "@/lib/utils";
import { TIER_FILL, tierOf } from "@/lib/analytics/tiers";
import {
  AgentAvatar,
  PreviousRank,
  TrendIndicator,
  pctText,
  scoreText,
} from "../agents/performance-ui";

/** The leaderboard's podium and ranking table. The page loads the rows. */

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
            <div className="bg-card rounded-t-xl border border-b-0 p-5">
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
                  <span className="block font-serif text-[2rem] leading-none tracking-[-0.04em] tabular-nums">
                    {scoreText(r.performance.score)}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    score
                  </span>
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t pt-3 text-xs">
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
                "grid h-9 place-items-center rounded-b-xl border font-serif text-lg tabular-nums",
                rows.length === 3 && steps[i],
                i === 0
                  ? "bg-brand text-brand-foreground border-brand"
                  : "bg-muted",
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
      <h2 id="ranking" className="text-[0.9375rem] font-medium">
        Ranking
        <span className="text-muted-foreground ml-2 font-normal">
          {rows.filter((r) => r.eligible).length} ranked ·{" "}
          {rows.filter((r) => !r.eligible).length} with insufficient data
        </span>
      </h2>
      <Table label="Agent ranking">
        <THead>
          <tr>
            <TH>#</TH>
            <TH>Agent</TH>
            <TH align="right">Score</TH>
            <TH>QA score</TH>
            <TH align="right" className="hidden lg:table-cell">
              Compliance
            </TH>
            <TH align="right" className="hidden xl:table-cell">
              Resolution
            </TH>
            <TH align="right" className="hidden xl:table-cell">
              Communication
            </TH>
            <TH align="right" className="hidden xl:table-cell">
              Customer
            </TH>
            <TH align="right">Calls</TH>
            <TH className="hidden md:table-cell">Previous rank</TH>
            <TH className="hidden sm:table-cell">Trend</TH>
          </tr>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.id}>
              <TD className="w-14">
                {r.rank != null ? (
                  <span
                    className={cn(
                      "grid size-7 place-items-center rounded-full text-xs font-semibold tabular-nums",
                      r.rank <= 3
                        ? "bg-brand-soft text-brand-ink"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {r.rank}
                  </span>
                ) : (
                  <span className="text-muted-foreground text-xs whitespace-nowrap">
                    Not ranked
                  </span>
                )}
              </TD>
              <TD className="whitespace-nowrap">
                <span className="flex items-center gap-2.5">
                  <AgentAvatar name={r.name} className="size-8" />
                  <span className="grid min-w-0">
                    <Link
                      href={profileHref(r.id)}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {r.name}
                    </Link>
                    <span className="text-muted-foreground text-xs">
                      {r.team ?? "No team"}
                    </span>
                  </span>
                </span>
              </TD>
              <TD align="right" className="font-semibold">
                {r.eligible ? scoreText(r.performance.score) : "—"}
              </TD>
              <TD className="min-w-36">
                <QaBar value={r.metrics.qa} muted={!r.eligible} />
              </TD>
              <TD align="right" className="hidden lg:table-cell">
                {metric(r, r.metrics.compliance)}
              </TD>
              <TD align="right" className="hidden xl:table-cell">
                {metric(r, r.metrics.resolution)}
              </TD>
              <TD align="right" className="hidden xl:table-cell">
                {metric(r, r.metrics.communication)}
              </TD>
              <TD align="right" className="hidden xl:table-cell">
                {metric(r, r.metrics.customer)}
              </TD>
              <TD align="right">
                {r.metrics.calls.toLocaleString("en")}
                {!r.eligible && (
                  <span className="text-muted-foreground block text-xs whitespace-nowrap">
                    of {settings.minCalls} needed
                  </span>
                )}
              </TD>
              <TD className="hidden md:table-cell">
                <PreviousRank rank={r.rank} previous={r.previousRank} />
              </TD>
              <TD className="hidden sm:table-cell">
                <TrendIndicator trend={r.trend} change={r.change} compact />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </section>
  );
}

/** The QA score with a bar in its tier's colour. */
function QaBar({ value, muted }: { value: number | null; muted: boolean }) {
  const t = tierOf(value);
  return (
    <span className="flex items-center gap-2">
      <span className="bg-muted h-[5px] flex-1 overflow-hidden rounded-full">
        {t && value != null && (
          <span
            className={cn(
              "block h-full rounded-full",
              TIER_FILL[t],
              muted && "opacity-50",
            )}
            style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
          />
        )}
      </span>
      <span
        className={cn(
          "w-11 text-right text-sm tabular-nums",
          muted && "text-muted-foreground",
        )}
      >
        {pctText(value)}
      </span>
    </span>
  );
}
