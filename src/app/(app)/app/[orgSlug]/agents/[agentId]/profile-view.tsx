import Link from "next/link";
import { ArrowLeft, CircleAlert, ListOrdered, Phone } from "lucide-react";
import {
  COMPONENT_LABELS,
  TREND_LABELS,
  type AgentMetrics,
  type CoachingState,
  type PerformanceScore,
  type Trend,
} from "@/lib/performance/ranking";
import {
  metPct,
  type AreaScore,
  type CriterionStats,
  type Tip,
} from "@/lib/performance/profile";
import { formatDuration } from "@/lib/calls/files";
import { delta } from "@/lib/analytics/period";
import { Panel } from "@/components/app/panel";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import {
  ScoreTrendChart,
  ShareBar,
  type Bucket,
  type TrendPoint,
} from "@/components/app/charts";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import {
  CallComplianceBadge,
  type CallCompliance,
} from "@/components/app/compliance-badges";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AgentAvatar,
  CoachingStatus,
  pctText,
  scoreText,
} from "../performance-ui";

/**
 * The agent profile, section by section. The page loads and works out the figures; these only
 * show them, so every section can be checked with made-up figures too.
 */

export function profileDates(timeZone: string) {
  return {
    date: new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    }),
    dateTime: new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    }),
  };
}

const signed = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toLocaleString("en", {
    maximumFractionDigits: 1,
  })}`;

export type Position =
  | { kind: "archived" }
  | { kind: "ranked"; rank: number; of: number }
  | { kind: "unranked"; calls: number; minCalls: number };

export function ProfileHeader({
  name,
  details,
  backHref,
  callsHref,
  leaderboardHref,
  position,
  period,
  timeZone,
  coaching,
  calls,
  reviewed,
}: {
  name: string;
  /** Agent ID, team, department and team leader, as far as known. */
  details: string[];
  backHref: string;
  callsHref: string;
  leaderboardHref: string;
  position: Position;
  period: { label: string; from: string; to: string };
  timeZone: string;
  coaching: { state: CoachingState; reasons: string[] } | null;
  calls: number;
  reviewed: number;
}) {
  const { date } = profileDates(timeZone);
  return (
    <header className="grid gap-4 px-4 pt-5 pb-1 sm:px-6 lg:px-8">
      <Link
        href={backHref}
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Agent performance
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <AgentAvatar name={name} className="size-11 text-sm" />
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight">
              {name}
            </h1>
            <p className="text-muted-foreground text-sm">
              {details.join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href={callsHref}>
              <Phone /> View calls
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href={leaderboardHref}>
              <ListOrdered /> Leaderboard
            </Link>
          </Button>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-y py-3 text-sm lg:grid-cols-4">
        <Fact label="Current position">
          {position.kind === "archived" ? (
            <span className="text-muted-foreground">Archived, not ranked</span>
          ) : position.kind === "ranked" ? (
            <>
              <span className="font-semibold tabular-nums">
                Rank {position.rank}
              </span>{" "}
              <span className="text-muted-foreground">
                of {position.of} ranked agent{position.of === 1 ? "" : "s"}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">
              Insufficient data: {position.calls} of {position.minCalls} audited
              calls
            </span>
          )}
        </Fact>
        <Fact label="Reporting period">
          {period.label}{" "}
          <span className="text-muted-foreground">
            ({date.format(new Date(period.from))} –{" "}
            {date.format(new Date(period.to))})
          </span>
        </Fact>
        <Fact label="Coaching">
          {coaching ? (
            <CoachingStatus state={coaching.state} reasons={coaching.reasons} />
          ) : (
            <span className="text-muted-foreground">No audited calls</span>
          )}
        </Fact>
        <Fact label="Checked by a reviewer">
          {calls ? (
            <>
              <span className="tabular-nums">{reviewed}</span>{" "}
              <span className="text-muted-foreground">
                of {calls} audited call{calls === 1 ? "" : "s"}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </Fact>
      </dl>
    </header>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export type OpenDispute = {
  id: string;
  callId: string;
  /** The criterion the agent disputed, by its label. */
  label: string;
};

/** Disputed results on the agent's calls that wait for a reviewer. */
export function DisputesNotice({
  disputes,
  total,
  callsBase,
}: {
  disputes: OpenDispute[];
  total: number;
  callsBase: string;
}) {
  if (!disputes.length) return null;
  const shown = disputes.slice(0, 6);
  return (
    <div
      role="status"
      className="bg-review-soft text-review flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg px-4 py-3 text-sm"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="font-medium">
        {total} disputed result{total === 1 ? " is" : "s are"} waiting for a
        review.
      </p>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {shown.map((d) => (
          <li key={d.id}>
            <Link
              href={`${callsBase}/${d.callId}`}
              className="underline underline-offset-4"
            >
              Call {d.callId.slice(0, 8).toUpperCase()}: {d.label}
            </Link>
          </li>
        ))}
        {total > shown.length && <li>and {total - shown.length} more</li>}
      </ul>
    </div>
  );
}

export function ProfileKpis({
  metrics,
  previous,
  trend,
  change,
  minCalls,
  previousLabel,
  callsHref,
  criticalHref,
}: {
  metrics: AgentMetrics;
  previous: AgentMetrics | null;
  trend: Trend;
  change: number | null;
  minCalls: number;
  previousLabel: string;
  callsHref: string;
  criticalHref: string;
}) {
  return (
    <KpiGrid>
      <Kpi
        label="Average QA score"
        value={pctText(metrics.qa)}
        change={{
          value: delta(metrics.qa, previous?.qa),
          unit: "pts",
          good: "up",
        }}
        previousLabel={previousLabel}
      />
      <Kpi
        label="Compliance"
        value={pctText(metrics.compliance)}
        caption={
          metrics.checked
            ? `of ${metrics.checked} call${metrics.checked === 1 ? "" : "s"} with a rule checked`
            : "No compliance rule checked"
        }
        change={{
          value: delta(metrics.compliance, previous?.compliance),
          unit: "pts",
          good: "up",
        }}
        previousLabel={previousLabel}
      />
      <Kpi
        label="Calls evaluated"
        value={metrics.calls.toLocaleString("en")}
        change={{
          value: previous ? metrics.calls - previous.calls : null,
          unit: "",
          good: "up",
        }}
        previousLabel={previousLabel}
        href={metrics.calls ? callsHref : undefined}
      />
      <Kpi
        label="Critical failures"
        value={metrics.critical.toLocaleString("en")}
        tone={metrics.critical ? "alert" : undefined}
        change={{
          value: previous ? metrics.critical - previous.critical : null,
          unit: "",
          good: "down",
        }}
        previousLabel={previousLabel}
        href={metrics.critical ? criticalHref : undefined}
      />
      <Kpi
        label="Performance trend"
        value={trend === "unknown" ? "—" : TREND_LABELS[trend]}
        caption={
          change != null && trend !== "unknown"
            ? `Average QA score ${signed(change)} pts from the ${previousLabel}`
            : `Not enough data: needs ${minCalls} audited calls in this and the ${previousLabel}`
        }
      />
    </KpiGrid>
  );
}

/** How the agent's performance score is made up, part by part. */
export function ScoreBreakdown({
  performance,
  eligible,
  minCalls,
  methodologyHref,
}: {
  performance: PerformanceScore;
  eligible: boolean;
  minCalls: number;
  methodologyHref: string;
}) {
  return (
    <Panel
      id="score"
      title="Performance score"
      description="What places the agent on the leaderboard: each part weighted by your organization's ranking weights."
      actions={
        <Link
          href={methodologyHref}
          className="text-sm underline-offset-4 hover:underline"
        >
          How the ranking works
        </Link>
      }
    >
      {performance.score == null ? (
        <p className="text-muted-foreground text-sm">
          No audited calls in this period, so there is no score yet.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[12rem_minmax(0,1fr)]">
          <div className="grid content-start gap-1">
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
              {scoreText(performance.score)}
            </p>
            <p className="text-muted-foreground text-xs">
              {eligible
                ? "out of 100"
                : `out of 100 · not ranked until ${minCalls} audited calls`}
            </p>
          </div>
          <Table
            bare
            label="Parts of the performance score"
            className="rounded-md border"
          >
            <THead>
              <tr>
                <TH>Part</TH>
                <TH align="right">Agent</TH>
                <TH align="right">Weight</TH>
                <TH align="right">Adds</TH>
              </tr>
            </THead>
            <TBody>
              {performance.parts.map((p) => (
                <tr key={p.component}>
                  <TD>{COMPONENT_LABELS[p.component]}</TD>
                  <TD align="right">{pctText(p.value)}</TD>
                  <TD align="right">
                    {Math.round(p.share)}%
                    {Math.round(p.share) !== p.weight && (
                      <span className="text-muted-foreground block text-xs">
                        set at {p.weight}%
                      </span>
                    )}
                  </TD>
                  <TD align="right" className="font-medium">
                    {scoreText(p.points)}
                  </TD>
                </tr>
              ))}
              {performance.missing.map((c) => (
                <tr key={c}>
                  <TD className="text-muted-foreground">
                    {COMPONENT_LABELS[c]}
                  </TD>
                  <TD
                    align="right"
                    colSpan={3}
                    className="text-muted-foreground text-xs"
                  >
                    Not measured on these calls; its weight is shared among the
                    other parts
                  </TD>
                </tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </Panel>
  );
}

const VIEWS: { key: Bucket; label: string; noun: string }[] = [
  { key: "day", label: "Daily", noun: "day" },
  { key: "week", label: "Weekly", noun: "week" },
  { key: "month", label: "Monthly", noun: "month" },
];

/** QA score and compliance over the period, per day, week or month. */
export function TrendCharts({
  name,
  view,
  viewHrefs,
  qaPoints,
  compliancePoints,
  passMark,
}: {
  name: string;
  view: Bucket;
  viewHrefs: Record<Bucket, string>;
  qaPoints: TrendPoint[];
  compliancePoints: TrendPoint[];
  passMark: number | null;
}) {
  const noun = VIEWS.find((v) => v.key === view)?.noun ?? view;
  return (
    <section aria-labelledby="over-time" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="over-time" className="text-sm font-medium">
          Over time
        </h2>
        <nav
          aria-label="Chart view"
          className="bg-muted inline-flex rounded-lg p-0.5"
        >
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={viewHrefs[v.key]}
              aria-current={v.key === view ? "page" : undefined}
              scroll={false}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium",
                v.key === view
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="QA score"
          description={
            passMark != null
              ? `Average score per ${noun}; the line marks the ${passMark}% pass mark of the default scorecard.`
              : `Average score per ${noun}.`
          }
        >
          <ScoreTrendChart
            points={qaPoints}
            bucket={view}
            threshold={passMark}
            label={`${name}'s average QA score per ${noun}`}
          />
        </Panel>
        <Panel
          title="Compliance"
          description={`Calls with no compliance breach per ${noun}, among calls with a rule checked.`}
        >
          <ScoreTrendChart
            points={compliancePoints}
            bucket={view}
            label={`${name}'s compliance per ${noun}`}
            measure="compliance"
          />
        </Panel>
      </div>
    </section>
  );
}

/** Points earned per scorecard area, next to the whole organization. */
export function AreaPanel({
  areas,
}: {
  areas: (AreaScore & { orgPct: number | null })[];
}) {
  return (
    <Panel
      title="Performance by evaluation category"
      description="Points earned in each scorecard area, next to the whole organization for the same period."
    >
      {areas.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No scorecard section was tagged with a performance area on these
          calls. Tag sections in the scorecard editor to see this.
        </p>
      ) : (
        <ul className="grid gap-3">
          {areas.map((a) => (
            <li
              key={a.area}
              className="grid gap-1 sm:grid-cols-[14rem_minmax(0,1fr)_9rem] sm:items-center sm:gap-4"
            >
              <span className="text-sm">{a.label}</span>
              <ShareBar value={a.pct} />
              <span className="text-muted-foreground text-xs sm:text-right">
                {a.orgPct != null
                  ? `Organization ${Math.round(a.orgPct)}%`
                  : "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export type RecentCall = {
  id: string;
  short_id: string;
  call_at: string;
  duration_ms: number | null;
  score_pct: number | null;
  passed: boolean | null;
  critical: boolean | null;
  reviewed: boolean;
  compliance: CallCompliance | null;
};

export function RecentCallsPanel({
  calls,
  total,
  callsHref,
  callsBase,
  disputed,
  timeZone,
}: {
  calls: RecentCall[];
  /** Audited calls in the period. */
  total: number;
  callsHref: string;
  callsBase: string;
  /** Calls with an open dispute. */
  disputed: Set<string>;
  timeZone: string;
}) {
  const { dateTime } = profileDates(timeZone);
  return (
    <Panel
      title="Recent audited calls"
      description={
        total === 0 || calls.length === 0
          ? "The latest audited calls in the period."
          : calls.length >= total
            ? `${total === 1 ? "The" : `All ${total}`} audited call${total === 1 ? "" : "s"} in the period.`
            : `The latest ${calls.length} of ${total} audited calls in the period.`
      }
      actions={
        total > 0 ? (
          <Link
            href={callsHref}
            className="text-sm underline-offset-4 hover:underline"
          >
            All calls
          </Link>
        ) : undefined
      }
    >
      {calls.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No audited calls in this period.
        </p>
      ) : (
        <Table
          bare
          label="Recent audited calls"
          className="-mx-4 -mb-4 border-t"
        >
          <THead>
            <tr>
              <TH>Call</TH>
              <TH>Date</TH>
              <TH align="right">Duration</TH>
              <TH>QA score</TH>
              <TH>Compliance</TH>
            </tr>
          </THead>
          <TBody>
            {calls.map((c) => (
              <TR key={c.id}>
                <TD className="whitespace-nowrap">
                  <Link
                    href={`${callsBase}/${c.id}`}
                    className="font-mono text-xs font-medium underline-offset-4 hover:underline"
                  >
                    {c.short_id}
                  </Link>
                  {disputed.has(c.id) && (
                    <span className="bg-review-soft text-review ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium">
                      Disputed
                    </span>
                  )}
                </TD>
                <TD className="text-muted-foreground whitespace-nowrap">
                  {dateTime.format(new Date(c.call_at))}
                </TD>
                <TD align="right" className="text-muted-foreground">
                  {c.duration_ms != null ? formatDuration(c.duration_ms) : "—"}
                </TD>
                <TD className="whitespace-nowrap">
                  {c.score_pct == null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <span
                      className={cn(
                        "font-medium tabular-nums",
                        c.passed ? "text-pass" : "text-alert",
                      )}
                    >
                      {Math.round(Number(c.score_pct))}%
                      <span className="sr-only">
                        {c.passed ? " passed" : " failed"}
                      </span>
                    </span>
                  )}
                  {c.critical && (
                    <span className="bg-alert-soft text-alert ml-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium">
                      Critical
                    </span>
                  )}
                  {c.reviewed && (
                    <span className="text-muted-foreground ml-1.5 text-xs">
                      Reviewed
                    </span>
                  )}
                </TD>
                <TD>
                  {c.compliance ? (
                    <CallComplianceBadge compliance={c.compliance} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Panel>
  );
}

/** Criteria the agent keeps missing, and the ones they reliably meet. */
export function PatternPanels({
  gaps,
  strengths,
  hasData,
}: {
  gaps: CriterionStats[];
  strengths: CriterionStats[];
  /** Whether any criterion was scored in the period. */
  hasData: boolean;
}) {
  const none = "No audited calls in this period.";
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Panel
        title="Repeated performance gaps"
        description="Criteria missed on two or more calls and met on fewer than 80% of them."
      >
        {gaps.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {hasData ? "Nothing missed repeatedly in this period." : none}
          </p>
        ) : (
          <PatternList items={gaps} tone="gap" />
        )}
      </Panel>
      <Panel
        title="Strong performance areas"
        description="Criteria met on 90% or more of at least three calls."
      >
        {strengths.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {hasData ? "No criterion met that consistently yet." : none}
          </p>
        ) : (
          <PatternList items={strengths} tone="strength" />
        )}
      </Panel>
    </div>
  );
}

function PatternList({
  items,
  tone,
}: {
  items: CriterionStats[];
  tone: "gap" | "strength";
}) {
  return (
    <ul className="grid gap-2.5">
      {items.map((s) => (
        <li key={s.key} className="grid gap-1">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0">
              {s.label}
              {s.section && (
                <span className="text-muted-foreground text-xs">
                  {" "}
                  · {s.section}
                </span>
              )}
            </span>
            <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
              met {s.met} of {s.applicable}
            </span>
          </span>
          <ShareBar
            value={metPct(s)}
            tone={tone === "gap" ? "review" : "series"}
          />
        </li>
      ))}
    </ul>
  );
}

/** What to work on: the worst repeated gaps, then the newest coaching tips from audited calls. */
export function RecommendationsPanel({
  gaps,
  tips,
  callsBase,
  timeZone,
}: {
  gaps: CriterionStats[];
  tips: Tip[];
  callsBase: string;
  timeZone: string;
}) {
  const { date } = profileDates(timeZone);
  return (
    <Panel
      title="Coaching recommendations"
      description="From the repeated gaps above and the coaching tips on this period's audited calls."
    >
      {gaps.length === 0 && tips.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nothing to recommend yet. Recommendations come from repeated gaps and
          from the tips on audited calls.
        </p>
      ) : (
        <ul className="grid gap-3 text-sm">
          {gaps.slice(0, 3).map((g) => (
            <li key={g.key} className="grid gap-0.5">
              <span className="font-medium">
                Work on &ldquo;{g.label}&rdquo;
              </span>
              <span className="text-muted-foreground text-xs">
                Fully met on {g.met} of {g.applicable} calls (
                {Math.round(metPct(g) ?? 0)}%).
              </span>
            </li>
          ))}
          {tips.map((t) => (
            <li key={`${t.callId}-${t.text}`} className="grid gap-0.5">
              <span>{t.text}</span>
              <Link
                href={`${callsBase}/${t.callId}`}
                className="text-muted-foreground w-fit text-xs underline-offset-4 hover:underline"
              >
                From call {t.callId.slice(0, 8).toUpperCase()}
                {t.at ? `, ${date.format(new Date(t.at))}` : ""}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const SESSION_STATUS = {
  planned: "Planned",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;
const ACTION_STATUS = {
  open: "Open",
  done: "Done",
  cancelled: "Cancelled",
} as const;

export type HistorySession = {
  id: string;
  status: keyof typeof SESSION_STATUS;
  /** When it took place, is planned for, or was set up. */
  when: string;
  /** The criteria it focuses on, by label. */
  focus: string[];
  /** The outcome of a completed session, else its agenda. */
  note: string | null;
};

export type HistoryAction = {
  id: string;
  title: string;
  status: keyof typeof ACTION_STATUS;
  /** YYYY-MM-DD. */
  dueOn: string | null;
  completedAt: string | null;
};

export function CoachingHistoryPanel({
  name,
  sessions,
  actions,
  timeZone,
}: {
  name: string;
  sessions: HistorySession[];
  actions: HistoryAction[];
  timeZone: string;
}) {
  const { date } = profileDates(timeZone);
  const day = (ymd: string) => date.format(new Date(`${ymd}T12:00:00Z`));
  return (
    <Panel
      title="Coaching history"
      description="Sessions and agreed actions, newest first."
    >
      {sessions.length === 0 && actions.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No coaching recorded for {name} yet.
        </p>
      ) : (
        <div className="grid gap-4">
          {sessions.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Sessions
              </h3>
              <ul className="divide-y rounded-md border text-sm">
                {sessions.map((s) => (
                  <li key={s.id} className="grid gap-0.5 px-3 py-2">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">
                        {SESSION_STATUS[s.status]}
                        {s.focus.length > 0 && (
                          <span className="text-muted-foreground font-normal">
                            {" "}
                            · {s.focus.join(", ")}
                          </span>
                        )}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {date.format(new Date(s.when))}
                      </span>
                    </span>
                    {s.note && (
                      <span className="text-muted-foreground line-clamp-2 text-xs">
                        {s.note}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {actions.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Actions
              </h3>
              <ul className="divide-y rounded-md border text-sm">
                {actions.map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2"
                  >
                    <span>{a.title}</span>
                    <span className="text-muted-foreground text-xs">
                      {ACTION_STATUS[a.status]}
                      {a.status === "open" && a.dueOn
                        ? ` · due ${day(a.dueOn)}`
                        : ""}
                      {a.status === "done" && a.completedAt
                        ? ` · ${date.format(new Date(a.completedAt))}`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
