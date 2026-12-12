import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import type { CallStatus } from "@/lib/supabase/database.types";
import { orgTimeZone, orgUtcOffsetHours } from "@/lib/analytics/period";
import { localDayRange } from "@/lib/analytics/overview";
import {
  activityTotals,
  readDailyActivity,
  todayAndYesterday,
} from "@/lib/analytics/daily";
import { addDays } from "@/lib/dates";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { Kpi, KpiGrid, pct } from "@/components/app/kpi";
import { Panel } from "@/components/app/panel";
import { ScoreTrendChart, VolumeChart } from "@/components/app/charts";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Overview" };

const fmt = (n: number) => n.toLocaleString("en");
const plural = (n: number, one: string, many = `${one}s`) =>
  `${fmt(n)} ${n === 1 ? one : many}`;
const DAY = 86_400_000;
const DAYS_SHOWN = 14;

/** Where each call is in the audit pipeline right now. */
const STAGES: {
  key: string;
  label: string;
  statuses: CallStatus[];
  step: "prepare" | "audit";
}[] = [
  {
    key: "preparing",
    label: "In preparation",
    statuses: ["queued", "transcribing"],
    step: "prepare",
  },
  {
    key: "ready",
    label: "Ready for audit",
    statuses: ["transcribed"],
    step: "audit",
  },
  {
    key: "auditing",
    label: "Being audited",
    statuses: ["grading"],
    step: "audit",
  },
  { key: "failed", label: "Failed", statuses: ["failed"], step: "prepare" },
];

/**
 * Overview: the day's activity. What arrived, what was prepared (transcribed, speakers separated)
 * and what was audited today, against yesterday; where calls stand in the pipeline right now; the
 * last two weeks day by day; and the calls audited today. Days are the organization's local days.
 * People who see only their own calls (agents) see only their own activity.
 */
export default async function OverviewPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const supabase = await createClient();
  const offset = orgUtcOffsetHours(org.country);
  const tz = orgTimeZone(org.country);
  const range = localDayRange(
    { to: new Date().toISOString(), days: DAYS_SHOWN },
    offset,
  );
  const todayStart = new Date(Date.parse(range.to) - DAY).toISOString();
  const base = `/app/${org.slug}`;
  const canRun = can(role, "calls.upload") || can(role, "reviews.score");

  const [activityRes, stageCounts, auditedRes] = await Promise.all([
    supabase.rpc("daily_activity", {
      p_org: org.id,
      p_from: range.from,
      p_to: range.to,
      p_offset_hours: offset,
    }),
    Promise.all(
      STAGES.map((s) =>
        supabase
          .from("calls")
          .select("id", { count: "exact", head: true })
          .eq("org_id", org.id)
          .in("status", s.statuses),
      ),
    ),
    supabase
      .from("calls")
      .select(
        "id, original_filename, status, graded_at, final_evaluation_id, agent:agents(display_name)",
      )
      .eq("org_id", org.id)
      .in("status", ["scored", "needs_review"])
      .gte("graded_at", todayStart)
      .order("graded_at", { ascending: false })
      .limit(10),
  ]);
  if (activityRes.error) throw new Error(activityRes.error.message);
  if (auditedRes.error) throw new Error(auditedRes.error.message);

  const days = readDailyActivity(activityRes.data);
  const { today, yesterday } = todayAndYesterday(
    days,
    range.toDay,
    addDays(range.toDay, -1),
  );
  const totals = activityTotals(days);
  const stages = STAGES.map((s, k) => ({
    ...s,
    count: stageCounts[k]?.count ?? 0,
  }));
  const inPipeline = stages
    .filter((s) => s.key !== "failed")
    .reduce((a, s) => a + s.count, 0);

  const auditedCalls = auditedRes.data ?? [];
  const evalIds = auditedCalls
    .map((c) => c.final_evaluation_id)
    .filter((id): id is string => !!id);
  const { data: evals } = evalIds.length
    ? await supabase
        .from("evaluations")
        .select("id, score_pct, auto_failed, compliance_failed")
        .in("id", evalIds)
    : { data: [] };
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));

  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  });
  const longDay = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const shortDay = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const dayDate = (d: string) => new Date(`${d}T12:00:00Z`);
  const vsYesterday = "day before";
  const diff = (a: number | null, b: number | null) =>
    a == null || b == null ? null : Math.round((a - b) * 10) / 10;

  const maxStage = Math.max(1, ...stages.map((s) => s.count));

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Today, ${longDay.format(dayDate(today.day))}: calls received, prepared and audited.`}
        actions={
          can(role, "calls.upload") ? (
            <Button size="sm" asChild>
              <Link href={`${base}/calls/upload`}>
                Audit pipeline <ArrowRight />
              </Link>
            </Button>
          ) : undefined
        }
      />
      <PageBody className="grid gap-5">
        <KpiGrid>
          <Kpi
            label="Calls received today"
            value={fmt(today.received)}
            change={{
              value: today.received - yesterday.received,
              unit: "",
              good: "up",
            }}
            previousLabel={vsYesterday}
            caption="Uploaded or from your phone system"
          />
          <Kpi
            label="Prepared today"
            value={fmt(today.prepared)}
            change={{
              value: today.prepared - yesterday.prepared,
              unit: "",
              good: "up",
            }}
            previousLabel={vsYesterday}
            caption="Transcribed, speakers separated"
          />
          <Kpi
            label="Audited today"
            value={fmt(today.audited)}
            change={{
              value: today.audited - yesterday.audited,
              unit: "",
              good: "up",
            }}
            previousLabel={vsYesterday}
            caption="Scored against your scorecard"
            href={`${base}/calls`}
          />
          <Kpi
            label="Average QA score today"
            value={pct(today.avgQa)}
            change={{
              value: diff(today.avgQa, yesterday.avgQa),
              unit: "pts",
              good: "up",
            }}
            previousLabel={vsYesterday}
          />
          <Kpi
            label="Critical failures today"
            value={fmt(today.critical)}
            tone={today.critical > 0 ? "alert" : undefined}
            change={{
              value: today.critical - yesterday.critical,
              unit: "",
              good: "down",
            }}
            previousLabel={vsYesterday}
            caption="Failed on a critical criterion or rule"
          />
        </KpiGrid>

        <div className="grid items-start gap-5 lg:grid-cols-3">
          <div className="grid gap-5 lg:col-span-2">
            <Panel
              title={`Calls audited, last ${DAYS_SHOWN} days`}
              description={`${plural(totals.audited, "call")} audited in ${DAYS_SHOWN} days.`}
            >
              <VolumeChart
                points={days.map((d) => ({
                  date: d.day,
                  calls: d.audited,
                  value: d.avgQa,
                }))}
                bucket="day"
                height={200}
                empty="No call audited in the last two weeks."
                label={`Calls audited each day, last ${DAYS_SHOWN} days`}
              />
            </Panel>
            <Panel
              title={`Average QA score, last ${DAYS_SHOWN} days`}
              description={
                totals.avgQa == null
                  ? "Appears once calls are audited."
                  : `${pct(totals.avgQa)} across the ${DAYS_SHOWN} days.`
              }
            >
              <ScoreTrendChart
                points={days.map((d) => ({
                  date: d.day,
                  calls: d.audited,
                  value: d.avgQa,
                }))}
                bucket="day"
                empty="No scores yet in the last two weeks."
                label={`Average QA score each day, last ${DAYS_SHOWN} days`}
              />
            </Panel>
          </div>

          <div className="grid gap-5">
            <Panel
              title="Audit pipeline now"
              description={
                inPipeline > 0
                  ? `${plural(inPipeline, "call")} on the way to an audit.`
                  : "Nothing waiting: every call that arrived has been audited."
              }
            >
              <ul className="grid gap-3">
                {stages.map((s) => {
                  const inner = (
                    <>
                      <span className="flex items-center justify-between gap-3 text-sm">
                        <span>{s.label}</span>
                        <span
                          className={cn(
                            "font-serif text-xl leading-none tracking-[-0.02em] tabular-nums",
                            s.key === "failed" && s.count > 0 && "text-alert",
                          )}
                        >
                          {fmt(s.count)}
                        </span>
                      </span>
                      <span className="bg-muted mt-2 block h-1.5 overflow-hidden rounded-full">
                        <span
                          className={cn(
                            "block h-full rounded-full",
                            s.key === "failed" ? "bg-alert" : "bg-series",
                          )}
                          style={{ width: `${(s.count / maxStage) * 100}%` }}
                        />
                      </span>
                    </>
                  );
                  return (
                    <li key={s.key}>
                      {canRun && s.count > 0 ? (
                        <Link
                          href={`${base}/calls/upload?step=${s.step}`}
                          className="hover:bg-muted/60 -mx-2 block rounded-lg px-2 py-1.5"
                        >
                          {inner}
                        </Link>
                      ) : (
                        <div className="text-muted-foreground -mx-2 px-2 py-1.5">
                          {inner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>

            <Panel
              title="Audited today"
              description={
                auditedCalls.length
                  ? "The latest calls audited today."
                  : "No call audited yet today. Audits appear here as they finish."
              }
              actions={
                <Button size="sm" variant="outline" asChild>
                  <Link href={`${base}/calls`}>Call library</Link>
                </Button>
              }
            >
              {auditedCalls.length > 0 && (
                <ul className="-mx-2 grid">
                  {auditedCalls.map((c) => {
                    const e = c.final_evaluation_id
                      ? evalById.get(c.final_evaluation_id)
                      : undefined;
                    const critical = !!(e?.auto_failed || e?.compliance_failed);
                    // The hand-kept types don't know the calls → agents join.
                    const agent = (
                      c.agent as unknown as { display_name: string } | null
                    )?.display_name;
                    return (
                      <li key={c.id}>
                        <Link
                          href={`${base}/calls/${c.id}`}
                          className="hover:bg-muted/60 flex items-center justify-between gap-3 rounded-lg px-2 py-2"
                        >
                          <span className="grid min-w-0 gap-0.5">
                            <span className="truncate text-sm font-medium">
                              {c.original_filename ?? "Call"}
                            </span>
                            <span className="text-muted-foreground truncate text-xs">
                              {agent ?? "Unassigned"},{" "}
                              {c.graded_at ? time.format(new Date(c.graded_at)) : "—"}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                              critical
                                ? "bg-alert-soft text-alert"
                                : "bg-muted text-foreground",
                            )}
                          >
                            {pct(e?.score_pct ?? null)}
                            {critical && (
                              <span className="sr-only"> (critical failure)</span>
                            )}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>
        </div>

        <Panel
          title="Day by day"
          description={`The last ${DAYS_SHOWN} days, newest first.`}
        >
          <Table bare label="Daily activity">
            <THead>
              <tr>
                <TH>Day</TH>
                <TH align="right">Received</TH>
                <TH align="right">Prepared</TH>
                <TH align="right">Audited</TH>
                <TH align="right">Average QA score</TH>
                <TH align="right">Critical failures</TH>
              </tr>
            </THead>
            <TBody>
              {[...days].reverse().map((d) => (
                <TR key={d.day}>
                  <TD className="whitespace-nowrap">
                    {d.day === today.day
                      ? "Today"
                      : shortDay.format(dayDate(d.day))}
                  </TD>
                  <TD align="right">{fmt(d.received)}</TD>
                  <TD align="right">{fmt(d.prepared)}</TD>
                  <TD align="right">{fmt(d.audited)}</TD>
                  <TD align="right">{pct(d.avgQa)}</TD>
                  <TD
                    align="right"
                    className={cn(d.critical > 0 && "text-alert font-medium")}
                  >
                    {fmt(d.critical)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Panel>
      </PageBody>
    </>
  );
}
