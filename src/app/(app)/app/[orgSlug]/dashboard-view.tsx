import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  COMPLIANCE_STATES,
  type AreaBreakdown,
  type ComplianceState,
  type Failure,
  type Problem,
  type QualityFigures,
  type TeamFigures,
} from "@/lib/analytics/overview";
import { SEVERITY_LABELS } from "@/lib/compliance/findings";
import type { PerformanceRow } from "@/lib/performance/board";
import { ShareBar } from "@/components/app/charts";
import { Panel } from "@/components/app/panel";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import {
  AgentAvatar,
  CoachingStatus,
  TrendIndicator,
  pctText,
} from "./agents/performance-ui";

/**
 * The Quality Overview's panels. Every figure and row links to the records behind it; links are
 * worked out by the page, so these stay presentational.
 */

const fmt = (n: number) => n.toLocaleString("en");
const plural = (n: number, one: string, many = `${one}s`) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

const rowLink =
  "hover:bg-muted/60 focus-visible:ring-ring/40 -mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 outline-none focus-visible:ring-[3px]";

function MoreLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="text-brand-ink inline-flex items-center gap-1 text-xs font-medium underline-offset-2 hover:underline"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

const STATES: Record<ComplianceState, { label: string; tone: string }> = {
  breach: { label: "Breach", tone: "bg-alert" },
  review: { label: "Waiting for review", tone: "bg-review" },
  passed: { label: "Passed", tone: "bg-pass" },
  unchecked: { label: "No rules checked", tone: "bg-muted-foreground/30" },
};

/** Pass and failure rates, and the audited calls by compliance result as the calls table shows it. */
export function ComplianceOverview({
  figures,
  hrefs,
  pageHref,
}: {
  figures: QualityFigures;
  /** The audited calls with each result. */
  hrefs: Record<ComplianceState, string>;
  /** The Compliance page. */
  pageHref: string;
}) {
  const total = COMPLIANCE_STATES.reduce((n, s) => n + figures.mix[s], 0);
  const failRate = figures.passRate == null ? null : 100 - figures.passRate;
  return (
    <Panel
      title="Compliance overview"
      description="Audited calls against your compliance rules."
      actions={<MoreLink href={pageHref}>Compliance</MoreLink>}
    >
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-muted-foreground text-xs">Pass rate</dt>
          <dd className="text-xl font-semibold tracking-tight tabular-nums">
            {pctText(figures.passRate)}
          </dd>
          <dd className="text-muted-foreground text-xs">
            {figures.checked
              ? `of ${plural(figures.checked, "call")} with a rule checked`
              : "No rule checked yet"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Failure rate</dt>
          <dd
            className={cn(
              "text-xl font-semibold tracking-tight tabular-nums",
              failRate ? "text-alert" : undefined,
            )}
          >
            {pctText(failRate)}
          </dd>
          <dd className="text-muted-foreground text-xs">
            {plural(figures.breached, "call")} with a failure
          </dd>
        </div>
      </dl>
      {total > 0 && (
        <div
          className="bg-muted flex h-2 gap-px overflow-hidden rounded-full"
          aria-hidden="true"
        >
          {COMPLIANCE_STATES.map((s) =>
            figures.mix[s] > 0 ? (
              <span
                key={s}
                className={STATES[s].tone}
                style={{ width: `${(100 * figures.mix[s]) / total}%` }}
              />
            ) : null,
          )}
        </div>
      )}
      <ul aria-label="Audited calls by compliance result">
        {COMPLIANCE_STATES.map((s) => {
          const n = figures.mix[s];
          const content = (
            <>
              <span
                className={cn("size-2 shrink-0 rounded-full", STATES[s].tone)}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 text-sm">{STATES[s].label}</span>
              <span className="text-sm font-medium tabular-nums">{fmt(n)}</span>
              <span className="text-muted-foreground w-9 text-right text-xs tabular-nums">
                {total ? `${Math.round((100 * n) / total)}%` : "—"}
              </span>
            </>
          );
          return (
            <li key={s}>
              {n > 0 ? (
                <Link href={hrefs[s]} className={rowLink}>
                  {content}
                  <ChevronRight
                    className="text-muted-foreground size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                </Link>
              ) : (
                <div className={cn(rowLink, "hover:bg-transparent")}>
                  {content}
                  <span className="size-3.5 shrink-0" />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

type AgentLink = { row: PerformanceRow; href: string };

/** The best-ranked agents, and the agents whose results call for coaching. */
export function AgentPreview({
  top,
  attention,
  attentionTotal,
  agentsHref,
  attentionHref,
  minCalls,
}: {
  top: AgentLink[];
  attention: AgentLink[];
  /** Every flagged agent, when more than the preview shows. */
  attentionTotal: number;
  agentsHref: string;
  attentionHref: string;
  /** Audited calls an agent needs in the period to be ranked. */
  minCalls: number;
}) {
  return (
    <Panel
      title="Agent performance"
      description="Ranked on verified call evaluations in the period."
      actions={<MoreLink href={agentsHref}>All agents</MoreLink>}
    >
      <div className="grid gap-4">
        <section aria-labelledby="top-agents-heading" className="grid gap-1">
          <h3
            id="top-agents-heading"
            className="text-muted-foreground text-xs font-medium"
          >
            Top performers
          </h3>
          {top.length ? (
            <ol>
              {top.map(({ row, href }) => (
                <li key={row.id}>
                  <Link href={href} className={rowLink}>
                    <span className="text-muted-foreground w-4 shrink-0 text-right text-xs tabular-nums">
                      {row.rank}
                    </span>
                    <AgentAvatar
                      name={row.name}
                      className="size-7 text-[11px]"
                    />
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate text-sm font-medium">
                        {row.name}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {row.team ?? "No team"}
                      </span>
                    </span>
                    <span className="text-sm font-medium tabular-nums">
                      {pctText(row.metrics.qa)}
                    </span>
                    <TrendIndicator
                      trend={row.trend}
                      change={row.change}
                      compact
                      className="hidden w-20 justify-end sm:inline-flex"
                    />
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">
              Agents are ranked once they have{" "}
              {plural(minCalls, "audited call")} in the period.
            </p>
          )}
        </section>
        <section
          aria-labelledby="attention-agents-heading"
          className="grid gap-1"
        >
          <div className="flex items-center justify-between gap-2">
            <h3
              id="attention-agents-heading"
              className="text-muted-foreground text-xs font-medium"
            >
              Requiring attention
            </h3>
            {attentionTotal > attention.length && (
              <MoreLink href={attentionHref}>
                All {fmt(attentionTotal)}
              </MoreLink>
            )}
          </div>
          {attention.length ? (
            <ul>
              {attention.map(({ row, href }) => (
                <li key={row.id}>
                  <Link href={href} className={cn(rowLink, "items-start")}>
                    <AgentAvatar
                      name={row.name}
                      className="size-7 text-[11px]"
                    />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate text-sm font-medium">
                        {row.name}
                      </span>
                      <span className="text-muted-foreground text-xs leading-snug">
                        {row.coaching.reasons.join(" · ")}
                      </span>
                    </span>
                    <CoachingStatus
                      state={row.coaching.state}
                      reasons={row.coaching.reasons}
                      showReasons={false}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              Nobody is flagged by their results in the period.
            </p>
          )}
        </section>
      </div>
    </Panel>
  );
}

/** The criteria missed on the most calls. */
export function CommonFailures({
  items,
}: {
  items: (Failure & { critical: boolean; href: string })[];
}) {
  return (
    <Panel
      title="Common QA failures"
      description="Criteria not met, or only partly met, on the most audited calls."
    >
      {items.length ? (
        <ol className="grid gap-0.5">
          {items.map((f) => (
            <li key={f.key}>
              <Link href={f.href} className={cn(rowLink, "grid gap-1.5 py-2")}>
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-sm">
                    <span className="font-medium">{f.label}</span>
                    {f.critical && (
                      <span className="bg-alert-soft text-alert ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium">
                        Critical
                      </span>
                    )}
                    {f.section && (
                      <span className="text-muted-foreground block text-xs">
                        {f.section}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {fmt(f.misses)} of {plural(f.applicable, "call")}
                  </span>
                </span>
                <ShareBar
                  value={f.share}
                  tone={f.critical ? "alert" : "review"}
                />
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground text-sm">
          No criterion was missed in the period.
        </p>
      )}
    </Panel>
  );
}

export type AreaRow = Omit<AreaBreakdown, "criteria"> & {
  criteria: (AreaBreakdown["criteria"][number] & { href: string | null })[];
};

/** Points earned in each performance area, opening onto its criteria. */
export function EvaluationBreakdown({
  areas,
  passMark,
}: {
  areas: AreaRow[];
  passMark: number | null;
}) {
  return (
    <Panel
      title="Evaluation breakdown"
      description="Points earned in each area of the scorecard. Open an area for its criteria."
    >
      {areas.length ? (
        <ul className="divide-y">
          {areas.map((a) => (
            <li key={a.area}>
              <details className="group">
                <summary className="hover:bg-muted/40 -mx-2 grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-md px-2 py-2 sm:grid-cols-[auto_minmax(0,14rem)_minmax(0,1fr)] [&::-webkit-details-marker]:hidden">
                  <ChevronRight
                    className="text-muted-foreground size-3.5 transition-transform group-open:rotate-90"
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm">{a.label}</span>
                  <ShareBar
                    value={a.pct}
                    tone={
                      passMark != null && a.pct < passMark ? "review" : "series"
                    }
                    className="col-start-2 sm:col-start-auto"
                  />
                </summary>
                <ul className="grid gap-1.5 pt-1 pb-3 pl-6">
                  {a.criteria.map((c) => (
                    <li
                      key={c.key}
                      className="flex items-baseline justify-between gap-3 text-sm"
                    >
                      {c.href ? (
                        <Link
                          href={c.href}
                          className="min-w-0 underline-offset-2 hover:underline"
                        >
                          {c.label}
                        </Link>
                      ) : (
                        <span className="min-w-0">{c.label}</span>
                      )}
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {c.metPct == null
                          ? "—"
                          : // Rounded down, so a criterion missed even once never reads 100%.
                            `${Math.floor(c.metPct)}% met`}
                        {c.misses > 0 && ` · ${fmt(c.misses)} missed`}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          Scores by area appear once calls are audited against a scorecard whose
          sections have areas.
        </p>
      )}
    </Panel>
  );
}

/** Problems that came back on two or more calls. */
export function RecurringProblems({
  items,
}: {
  items: (Problem & { href: string })[];
}) {
  return (
    <Panel
      title="Recurring problems"
      description="Service-quality problems seen on two or more calls in the period."
    >
      {items.length ? (
        <ul className="grid gap-0.5">
          {items.map((p) => (
            <li key={p.kind === "rule" ? `rule-${p.key}` : p.kind}>
              <Link href={p.href} className={cn(rowLink, "items-start py-2")}>
                <AlertTriangle
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    p.kind === "rule" && p.severity === "critical"
                      ? "text-alert"
                      : "text-review",
                  )}
                  aria-hidden="true"
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm font-medium">
                    {p.kind === "rule"
                      ? p.title
                      : "Customer issue not fully resolved"}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {p.kind === "rule"
                      ? `${
                          (SEVERITY_LABELS as Record<string, string>)[
                            p.severity
                          ] ?? "Compliance"
                        } rule · failed on ${fmt(p.count)} of ${plural(p.of, "checked call")}`
                      : `${fmt(p.count)} of ${plural(p.of, "call")} where the outcome was clear`}
                  </span>
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {fmt(p.count)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          Nothing came up twice: no rule failed on more than one call, and no
          more than one customer issue was left unresolved.
        </p>
      )}
    </Panel>
  );
}

export type TeamRow = TeamFigures & {
  name: string;
  agentsHref: string | null;
  callsHref: string | null;
  criticalHref: string | null;
};

/** Audited calls by each agent's current team. */
export function TeamTable({ rows }: { rows: TeamRow[] }) {
  const link = "underline-offset-2 hover:underline";
  return (
    <section aria-labelledby="team-performance-heading" className="grid gap-2">
      <div className="grid gap-0.5">
        <h2 id="team-performance-heading" className="text-sm font-medium">
          Team performance
        </h2>
        <p className="text-muted-foreground text-xs">
          Audited calls in the period, by each agent&rsquo;s current team.
        </p>
      </div>
      <Table label="Team performance">
        <THead>
          <tr>
            <TH>Team</TH>
            <TH align="right">Agents</TH>
            <TH align="right">Audited calls</TH>
            <TH align="right">Average QA score</TH>
            <TH align="right">Compliance</TH>
            <TH align="right">Critical failures</TH>
          </tr>
        </THead>
        <TBody>
          {rows.map((t) => (
            <TR key={t.id ?? "none"}>
              <TD className="font-medium whitespace-nowrap">
                {t.agentsHref ? (
                  <Link href={t.agentsHref} className={link}>
                    {t.name}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">{t.name}</span>
                )}
              </TD>
              <TD align="right">{fmt(t.agents)}</TD>
              <TD align="right">
                {t.callsHref ? (
                  <Link href={t.callsHref} className={link}>
                    {fmt(t.calls)}
                  </Link>
                ) : (
                  fmt(t.calls)
                )}
              </TD>
              <TD align="right">{pctText(t.avgQa)}</TD>
              <TD align="right">{pctText(t.compliance)}</TD>
              <TD
                align="right"
                className={t.critical ? "text-alert font-medium" : undefined}
              >
                {t.criticalHref ? (
                  <Link href={t.criticalHref} className={link}>
                    {fmt(t.critical)}
                  </Link>
                ) : (
                  fmt(t.critical)
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </section>
  );
}

export type SetupItem = {
  icon: LucideIcon;
  title: string;
  body: string;
  done: boolean;
  href: string;
  cta: string;
};

/** What an organization still needs before calls can be audited well. */
export function SetupChecklist({ items }: { items: SetupItem[] }) {
  return (
    <section aria-labelledby="setup-heading" className="grid gap-2">
      <h2 id="setup-heading" className="text-sm font-medium">
        Audit setup
      </h2>
      <ul className="bg-card divide-y rounded-lg border">
        {items.map((x) => (
          <li key={x.title} className="flex items-center gap-3 px-4 py-3">
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full",
                x.done
                  ? "bg-pass-soft text-pass"
                  : "bg-muted text-muted-foreground",
              )}
              aria-hidden="true"
            >
              {x.done ? (
                <Check className="size-4" />
              ) : (
                <x.icon className="size-4" />
              )}
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-sm font-medium">
                {x.title}
                {x.done && <span className="sr-only"> (done)</span>}
              </span>
              <span className="text-muted-foreground text-xs">{x.body}</span>
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={x.href}>{x.cta}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
