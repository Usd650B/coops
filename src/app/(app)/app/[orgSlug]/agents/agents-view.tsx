import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { PerformanceRow } from "@/lib/performance/load";
import {
  COMPLIANCE_FLOOR,
  type CoachingState,
} from "@/lib/performance/ranking";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { ShareBar } from "@/components/app/charts";
import { cn } from "@/lib/utils";
import { CoachingStatus, TrendIndicator, pctText } from "./performance-ui";

/** The Agent performance table and its sorting. The page loads the rows; this only shows them. */

export const SORTS = [
  "rank",
  "agent",
  "team",
  "calls",
  "qa",
  "compliance",
  "trend",
  "coaching",
] as const;
export type Sort = (typeof SORTS)[number];
export type Dir = "asc" | "desc";
export const DEFAULT_DIR: Record<Sort, Dir> = {
  rank: "asc",
  agent: "asc",
  team: "asc",
  calls: "desc",
  qa: "desc",
  compliance: "desc",
  trend: "desc",
  coaching: "asc",
};
const COACHING_ORDER: Record<CoachingState, number> = {
  needs_coaching: 0,
  in_coaching: 1,
  on_track: 2,
  too_few_calls: 3,
};

function sortValue(r: PerformanceRow, s: Sort): string | number | null {
  switch (s) {
    case "rank":
      return r.rank;
    case "agent":
      return r.name.toLowerCase();
    case "team":
      return r.team?.toLowerCase() ?? null;
    case "calls":
      return r.metrics.calls;
    case "qa":
      return r.metrics.qa;
    case "compliance":
      return r.metrics.compliance;
    case "trend":
      return r.change;
    case "coaching":
      return COACHING_ORDER[r.coaching.state];
  }
}

/** Sorted by one column; empty values always last, then by name. */
export function sortRows(rows: PerformanceRow[], sort: Sort, dir: Dir) {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, sort);
    const vb = sortValue(b, sort);
    if (va == null || vb == null)
      return va == null && vb == null
        ? a.name.localeCompare(b.name)
        : va == null
          ? 1
          : -1;
    const c =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb));
    return c * sign || a.name.localeCompare(b.name);
  });
}

/** The page's own URL with a new sort; empty values leave the parameter out. */
export type SortHref = (patch: {
  sort?: string | null;
  dir?: string | null;
}) => string;

export function AgentsTable({
  rows,
  sort,
  dir,
  sortHref,
  profileHref,
  minCalls,
}: {
  rows: PerformanceRow[];
  sort: Sort;
  dir: Dir;
  sortHref: SortHref;
  profileHref: (agentId: string) => string;
  minCalls: number;
}) {
  const header = (s: Sort, label: string, align?: "right") => (
    <SortHeader
      sort={s}
      label={label}
      current={sort}
      dir={dir}
      href={sortHref}
      align={align}
    />
  );
  return (
    <Table label="Agent performance">
      <THead>
        <tr>
          {header("rank", "Rank")}
          {header("agent", "Agent")}
          {header("team", "Team")}
          {header("calls", "Calls evaluated", "right")}
          {header("qa", "Average QA score")}
          {header("compliance", "Compliance", "right")}
          {header("trend", "Trend")}
          {header("coaching", "Coaching")}
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.id}>
            <TD className="w-16 tabular-nums">
              {r.rank ?? (
                <span
                  className="text-muted-foreground"
                  title={`Needs ${minCalls} audited calls to be ranked`}
                >
                  —<span className="sr-only">Not ranked</span>
                </span>
              )}
            </TD>
            <TD>
              <Link
                href={profileHref(r.id)}
                className="font-medium underline-offset-4 hover:underline"
              >
                {r.name}
              </Link>
              {r.externalId && (
                <span className="text-muted-foreground block text-xs">
                  {r.externalId}
                </span>
              )}
            </TD>
            <TD>
              {r.team ?? <span className="text-muted-foreground">No team</span>}
              {r.department && (
                <span className="text-muted-foreground block text-xs">
                  {r.department}
                </span>
              )}
            </TD>
            <TD align="right">
              {r.metrics.calls.toLocaleString("en")}
              {!r.eligible && (
                <span className="text-muted-foreground block text-xs whitespace-nowrap">
                  of {minCalls} to rank
                </span>
              )}
            </TD>
            <TD>
              <ShareBar value={r.metrics.qa} className="w-36" />
            </TD>
            <TD
              align="right"
              className={cn(
                r.metrics.compliance != null &&
                  r.metrics.compliance < COMPLIANCE_FLOOR &&
                  "text-review font-medium",
              )}
            >
              {r.metrics.compliance == null ? (
                <span
                  className="text-muted-foreground"
                  title="No compliance rule was checked on these calls"
                >
                  —
                </span>
              ) : (
                pctText(r.metrics.compliance)
              )}
            </TD>
            <TD>
              <TrendIndicator trend={r.trend} change={r.change} />
            </TD>
            <TD>
              <CoachingStatus
                state={r.coaching.state}
                reasons={r.coaching.reasons}
              />
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function SortHeader({
  sort,
  label,
  current,
  dir,
  href,
  align,
}: {
  sort: Sort;
  label: string;
  current: Sort;
  dir: Dir;
  href: SortHref;
  align?: "right";
}) {
  const active = sort === current;
  const next: Dir = active
    ? dir === "asc"
      ? "desc"
      : "asc"
    : DEFAULT_DIR[sort];
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TH
      align={align}
      aria-sort={
        active ? (dir === "asc" ? "ascending" : "descending") : undefined
      }
    >
      <Link
        href={href({
          sort: sort === "rank" ? null : sort,
          dir: next === DEFAULT_DIR[sort] ? null : next,
        })}
        scroll={false}
        className={cn(
          "hover:text-foreground inline-flex items-center gap-1",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon
          className={cn("size-3", !active && "opacity-40")}
          aria-hidden="true"
        />
      </Link>
    </TH>
  );
}
