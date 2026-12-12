import Link from "next/link";
import { BarChart3, Trophy } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { num, rate } from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark, reportScope } from "@/lib/analytics/scope";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { ReportFilters } from "@/components/app/report-filters";
import { ShareBar } from "@/components/app/charts";
import { cn } from "@/lib/utils";

export const metadata = { title: "QA reports" };

type Summary = {
  calls: number;
  avg_pct: number | null;
  pass_rate: number | null;
  critical_misses: number;
};

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Nairobi",
});

/** An agent needs this many scored calls in the period to be ranked. */
const MIN_CALLS_TO_RANK = 1;

/**
 * Where scoring results land: the period's averages, agents ranked by average score, how each
 * check is going, and the latest scored calls. Every number comes from each call's final score.
 */
export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ p?: string; agent?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const period = await pagePeriod(sp.p);
  const scope = await reportScope(org.id, role, user.id, sp.agent);
  const supabase = await createClient();
  const agentArg = scope.agentId ?? null;
  const range = { p_org: org.id, p_from: period.from, p_to: period.to };

  const [
    { data: cur },
    agentRes,
    { data: criteria },
    info,
    passMark,
    { data: recent },
  ] = await Promise.all([
    supabase.rpc("analytics_summary", { ...range, p_agent: agentArg }),
    agentArg
      ? Promise.resolve({ data: [] })
      : supabase.rpc("analytics_agents", range),
    supabase.rpc("analytics_criteria", { ...range, p_agent: agentArg }),
    criterionInfo(org.id),
    defaultPassMark(org.id),
    (() => {
      let q = supabase
        .from("calls")
        .select("id, original_filename, call_at, agent_id, final_evaluation_id")
        .eq("org_id", org.id)
        .in("status", ["scored", "needs_review"])
        .not("final_evaluation_id", "is", null)
        .gte("call_at", period.from)
        .lt("call_at", period.to)
        .order("call_at", { ascending: false })
        .limit(20);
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
        .select("id, score_pct, passed, auto_failed")
        .in("id", evalIds)
    : { data: [] };
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));

  const s = (cur?.[0] ?? null) as Summary | null;
  const calls = Number(s?.calls ?? 0);
  const nameById = new Map(scope.agents.map((a) => [a.id, a.name]));

  const header = (
    <PageHeader
      title="QA reports"
      description={
        scope.agentName
          ? `Scoring results for ${scope.agentName}.`
          : "Scoring results across every audited call."
      }
    />
  );
  const filters = (
    <ReportFilters
      agents={scope.self ? undefined : scope.agents}
      agentId={scope.agentId}
    />
  );

  if (!calls)
    return (
      <>
        {header}
        <PageBody className="grid gap-6">
          {filters}
          <EmptyState
            icon={BarChart3}
            title={`No scored calls in the ${period.label.toLowerCase()}`}
            description="Results appear here once calls have been prepared and scored. Upload calls or connect your phone system to get started."
          />
        </PageBody>
      </>
    );

  const avg = num(s?.avg_pct);
  const pass = num(s?.pass_rate);

  const ranked = (agentRes.data ?? [])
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
  const top = ranked[0];

  const critRows = (criteria ?? [])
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

  return (
    <>
      {header}
      <PageBody className="grid gap-8">
        {filters}

        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Calls scored" value={calls.toLocaleString("en")} />
          <Tile
            label="Average score"
            value={avg == null ? "—" : `${avg}%`}
            note={passMark != null ? `Pass mark ${passMark}%` : undefined}
          />
          <Tile label="Pass rate" value={pass == null ? "—" : `${pass}%`} />
          <Tile
            label="Critical fails"
            value={Number(s?.critical_misses ?? 0).toLocaleString("en")}
            note="Calls failed on a critical check"
          />
        </dl>

        {!agentArg && (
          <section aria-labelledby="top-agents" className="grid gap-3">
            <h2 id="top-agents" className="font-medium">
              Top-scoring agents
            </h2>
            {top ? (
              <>
                <div className="bg-card flex flex-wrap items-center gap-4 rounded-xl border p-4">
                  <span className="bg-pass-soft text-pass grid size-10 place-items-center rounded-full">
                    <Trophy className="size-5" aria-hidden />
                  </span>
                  <div className="grid gap-0.5">
                    <p className="text-muted-foreground text-xs">
                      Top score · {period.label}
                    </p>
                    <p className="text-lg font-semibold">
                      {top.name}{" "}
                      <span className="text-pass">{top.avg ?? "—"}%</span>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Average over {top.calls} scored call
                      {top.calls === 1 ? "" : "s"}
                      {top.pass != null ? ` · ${top.pass}% passed` : ""}
                    </p>
                  </div>
                </div>
                <div className="bg-card overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="text-muted-foreground text-left text-xs">
                      <tr className="border-b">
                        <th scope="col" className="px-4 py-2 font-medium">
                          Rank
                        </th>
                        <th scope="col" className="px-4 py-2 font-medium">
                          Agent
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2 text-right font-medium"
                        >
                          Average score
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2 text-right font-medium"
                        >
                          Pass rate
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2 text-right font-medium"
                        >
                          Calls
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2 text-right font-medium"
                        >
                          Critical fails
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranked.map((a, i) => (
                        <tr key={a.id} className="border-b last:border-0">
                          <td className="text-muted-foreground px-4 py-2 tabular-nums">
                            {i + 1}
                          </td>
                          <td className="px-4 py-2">
                            <Link
                              href={`?p=${period.key}&agent=${a.id}`}
                              className="hover:underline"
                            >
                              {a.name}
                            </Link>
                          </td>
                          <td
                            className={cn(
                              "px-4 py-2 text-right font-medium tabular-nums",
                              passMark != null &&
                                a.avg != null &&
                                a.avg < passMark &&
                                "text-alert",
                            )}
                          >
                            {a.avg ?? "—"}%
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {a.pass ?? "—"}%
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {a.calls}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {a.critical}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                No scored calls are matched to an agent yet. Agents are matched
                from file names, or you can set the agent on each call.
              </p>
            )}
          </section>
        )}

        <div className="grid gap-8 lg:grid-cols-2">
          <section
            aria-labelledby="checks"
            className="grid content-start gap-3"
          >
            <h2 id="checks" className="font-medium">
              Scorecard checks
            </h2>
            <p className="text-muted-foreground -mt-2 text-xs">
              How often each check was met, weakest first.
            </p>
            <ul className="bg-card grid gap-3 rounded-xl border p-4">
              {critRows.map((c) => (
                <li key={c.key} className="grid gap-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      {c.label}
                      {c.critical && (
                        <span className="text-alert ml-1 text-xs">
                          Critical
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">{c.rate ?? "—"}%</span>
                  </div>
                  <ShareBar value={c.rate ?? 0} />
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-labelledby="latest"
            className="grid content-start gap-3"
          >
            <h2 id="latest" className="font-medium">
              Latest scored calls
            </h2>
            <ul className="bg-card divide-y rounded-xl border">
              {(recent ?? []).map((c) => {
                const e = c.final_evaluation_id
                  ? evalById.get(c.final_evaluation_id)
                  : null;
                return (
                  <li key={c.id}>
                    <Link
                      href={`/app/${org.slug}/calls/${c.id}`}
                      className="hover:bg-muted/50 flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <span className="grid min-w-0 gap-0.5">
                        <span className="truncate">{c.original_filename}</span>
                        <span className="text-muted-foreground text-xs">
                          {(c.agent_id && nameById.get(c.agent_id)) ||
                            "Unassigned"}{" "}
                          · {dateFmt.format(new Date(c.call_at))}
                        </span>
                      </span>
                      {e && (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                            e.passed
                              ? "bg-pass-soft text-pass"
                              : "bg-alert-soft text-alert",
                          )}
                        >
                          {Number(e.score_pct)}%
                          {e.auto_failed ? " · critical" : ""}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </PageBody>
    </>
  );
}

function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      {note && <dd className="text-muted-foreground mt-1 text-xs">{note}</dd>}
    </div>
  );
}
