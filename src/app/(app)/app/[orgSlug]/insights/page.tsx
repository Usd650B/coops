import { Lightbulb } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { num, rate } from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { reportScope } from "@/lib/analytics/scope";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { ReportFilters } from "@/components/app/report-filters";
import { ShareBar } from "@/components/app/charts";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata = { title: "Insights" };

/** Topics need this many calls before we call them rising. */
const MIN_TREND_CALLS = 3;

export default async function InsightsPage({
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

  const header = (
    <PageHeader
      title="Insights"
      description="Why customers call and how they leave, taken from each audited call. Use it to spot new problems early and to plan training."
    />
  );
  if (scope.self && !scope.agentId)
    return (
      <>
        {header}
        <PageBody>
          <EmptyState
            icon={Lightbulb}
            title="Your account isn't linked to an agent yet"
            description="Ask an admin to link your login to your agent profile in Settings → Agents."
          />
        </PageBody>
      </>
    );

  const [{ data: cur }, { data: prev }] = await Promise.all([
    supabase.rpc("analytics_topics", {
      p_org: org.id,
      p_from: period.from,
      p_to: period.to,
      p_agent: scope.agentId,
    }),
    supabase.rpc("analytics_topics", {
      p_org: org.id,
      p_from: period.prevFrom,
      p_to: period.from,
      p_agent: scope.agentId,
    }),
  ]);

  const total = (cur ?? []).reduce((n, t) => n + Number(t.calls), 0);
  const prevTotal = (prev ?? []).reduce((n, t) => n + Number(t.calls), 0);
  const prevShare = new Map(
    (prev ?? []).map((t) => [t.label.toLowerCase(), rate(Number(t.calls), prevTotal)]),
  );
  const topics = (cur ?? [])
    .map((t) => {
      const calls = Number(t.calls);
      const share = rate(calls, total)!;
      const before = prevShare.get(t.label.toLowerCase());
      const change = before == null ? null : Math.round((share - before) * 10) / 10;
      return {
        label: t.label,
        calls,
        share,
        avg: num(t.avg_pct),
        negative: rate(Number(t.negative), calls),
        isNew: prevTotal > 0 && before == null && calls >= MIN_TREND_CALLS,
        rising: change != null && change >= 5 && calls >= MIN_TREND_CALLS,
        change,
      };
    })
    .sort((a, b) => b.calls - a.calls || a.label.localeCompare(b.label));
  const negative = (cur ?? []).reduce((n, t) => n + Number(t.negative), 0);
  const positive = (cur ?? []).reduce((n, t) => n + Number(t.positive), 0);
  const watch = topics.filter((t) => t.rising || t.isNew);
  const unhappy = topics
    .filter((t) => t.calls >= MIN_TREND_CALLS && (t.negative ?? 0) >= 40)
    .sort((a, b) => (b.negative ?? 0) - (a.negative ?? 0))
    .slice(0, 3);

  const filters = (
    <ReportFilters
      agents={scope.self ? undefined : scope.agents}
      agentId={scope.agentId}
    />
  );

  if (!total)
    return (
      <>
        {header}
        <PageBody className="grid gap-6">
          {filters}
          <EmptyState
            icon={Lightbulb}
            title="No contact reasons yet"
            description="Each call's reason and the customer's mood are recorded when it's scored. Calls scored before this was added don't have one; grade them again to fill it in."
          />
        </PageBody>
      </>
    );

  return (
    <>
      {header}
      <PageBody className="grid gap-6">
        {filters}

        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Calls with a reason</dt>
            <dd className="mt-1 text-2xl font-semibold">{total.toLocaleString("en")}</dd>
            <dd className="text-muted-foreground mt-1 text-xs">
              {topics.length} topic{topics.length === 1 ? "" : "s"}
            </dd>
          </div>
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Customers unhappy at the end</dt>
            <dd className="mt-1 text-2xl font-semibold">{Math.round(rate(negative, total)!)}%</dd>
            <dd className="text-muted-foreground mt-1 text-xs">
              {Math.round(rate(positive, total)!)}% left happy
            </dd>
          </div>
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Top reason</dt>
            <dd className="mt-1 truncate text-2xl font-semibold">{topics[0]!.label}</dd>
            <dd className="text-muted-foreground mt-1 text-xs">
              {Math.round(topics[0]!.share)}% of calls
            </dd>
          </div>
        </dl>

        {(watch.length > 0 || unhappy.length > 0) && (
          <section className="grid gap-3 sm:grid-cols-2">
            {watch.length > 0 && (
              <div className="bg-review-soft/60 rounded-xl border p-4">
                <h2 className="text-sm font-medium">Growing</h2>
                <ul className="mt-2 grid gap-1 text-sm">
                  {watch.slice(0, 4).map((t) => (
                    <li key={t.label}>
                      <span className="font-medium">{t.label}</span>{" "}
                      <span className="text-muted-foreground">
                        {t.isNew
                          ? `new, ${t.calls} calls`
                          : `${Math.round(t.share)}% of calls, up ${t.change} pts`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {unhappy.length > 0 && (
              <div className="bg-alert-soft/60 rounded-xl border p-4">
                <h2 className="text-sm font-medium">Leaving customers unhappy</h2>
                <ul className="mt-2 grid gap-1 text-sm">
                  {unhappy.map((t) => (
                    <li key={t.label}>
                      <span className="font-medium">{t.label}</span>{" "}
                      <span className="text-muted-foreground">
                        {Math.round(t.negative!)}% of {t.calls} calls end unhappy
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <section className="bg-card overflow-x-auto rounded-xl border">
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 className="font-medium">Why customers call</h2>
            <p className="text-muted-foreground text-sm">
              Most common first. Change is against the {period.days} days before.
            </p>
          </div>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium sm:px-5">Reason</th>
                <th className="w-56 px-4 py-2.5 font-medium">Share of calls</th>
                <th className="px-4 py-2.5 text-right font-medium">Calls</th>
                <th className="px-4 py-2.5 text-right font-medium">Change</th>
                <th className="px-4 py-2.5 text-right font-medium">Average score</th>
                <th className="px-4 py-2.5 text-right font-medium">Ended unhappy</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {topics.map((t) => (
                <tr key={t.label}>
                  <td className="px-4 py-2.5 sm:px-5">
                    <span className="font-medium">{t.label}</span>
                    {t.isNew && <Badge className="bg-review-soft text-review ml-2">New</Badge>}
                    {t.rising && (
                      <Badge className="bg-review-soft text-review ml-2">Growing</Badge>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <ShareBar value={t.share} />
                  </td>
                  <td className="px-4 py-2.5 text-right">{t.calls}</td>
                  <td className="text-muted-foreground px-4 py-2.5 text-right text-xs">
                    {t.change == null
                      ? "—"
                      : t.change === 0
                        ? "No change"
                        : `${t.change > 0 ? "+" : t.change < 0 ? "−" : ""}${Math.abs(t.change)} pts`}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {t.avg == null ? "—" : `${Math.round(t.avg)}%`}
                  </td>
                  <td
                    className={cn(
                      "px-4 py-2.5 text-right",
                      (t.negative ?? 0) >= 40 && t.calls >= MIN_TREND_CALLS && "text-alert",
                    )}
                  >
                    {t.negative == null ? "—" : `${Math.round(t.negative)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </PageBody>
    </>
  );
}
