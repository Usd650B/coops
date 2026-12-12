import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck, X } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { orgPeople } from "@/lib/reviews/people";
import { pagePeriod } from "@/lib/analytics/period-server";
import { orgTimeZone, orgUtcOffsetHours } from "@/lib/analytics/period";
import { localDayRange } from "@/lib/analytics/overview";
import { dateLabeller, daySpanText } from "@/lib/dates";
import {
  DEFAULT_DIR,
  EVALUATION_SORTS,
  EVALUATION_TABS,
  NARROW_VIEWS,
  RESULT_OPTIONS,
  VIEW_TAB,
  evaluationListQuery,
  hasFilters,
  modelName,
  parseEvaluationListParams,
  sortChange,
  stateInfo,
  type EvaluationListParams,
  type EvaluationSort,
  type EvaluationView,
} from "@/lib/evaluations/list-params";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Kpi, KpiGrid, pct } from "@/components/app/kpi";
import { FilterBar } from "@/components/app/filter-bar";
import { Pager } from "@/components/app/pager";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EvaluationsTable, type EvaluationTableRow } from "./evaluations-table";

export const metadata = { title: "AI evaluations" };

const PAGE_SIZE = 25;
const fmt = (n: number) => n.toLocaleString("en");
const plural = (n: number, one: string, many = `${one}s`) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

/**
 * AI Evaluations: every evaluation the AI made in the reporting period (whole local days), with
 * what happened to it since: still standing, unsure, disputed, approved or changed by a reviewer,
 * or replaced by a later version. Each opens its call's audit workspace, where it can be reviewed.
 */
export default async function EvaluationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.view_all")) redirect(`/app/${org.slug}`);

  const p: EvaluationListParams = parseEvaluationListParams(sp);
  const period = await pagePeriod(sp.p);
  const range = localDayRange(period, orgUtcOffsetHours(org.country));
  const span = { p_org: org.id, p_from: range.from, p_to: range.to };
  const scope = { p_agent: p.agent, p_scorecard: p.scorecard };

  const base = `/app/${org.slug}/evaluations`;
  const href = (change: Partial<EvaluationListParams> = {}) => {
    const query = evaluationListQuery(p, change);
    return query ? `${base}?${query}` : base;
  };

  const supabase = await createClient();
  const [listRes, summaryRes, agentsRes, scorecardsRes, people] =
    await Promise.all([
      supabase.rpc("evaluation_list", {
        ...span,
        ...scope,
        p_state: p.view,
        p_result: p.result,
        p_q: p.q || null,
        p_sort: p.sort,
        p_desc: p.dir === "desc",
        p_limit: PAGE_SIZE,
        p_offset: (p.page - 1) * PAGE_SIZE,
      }),
      supabase.rpc("evaluation_summary", { ...span, ...scope }),
      supabase
        .from("agents")
        .select("id, display_name, archived")
        .eq("org_id", org.id)
        .order("display_name")
        .limit(2000),
      supabase
        .from("scorecards")
        .select("id, name, archived")
        .eq("org_id", org.id)
        .order("name"),
      orgPeople(org.id),
    ]);
  if (listRes.error) throw new Error(listRes.error.message);
  if (summaryRes.error) throw new Error(summaryRes.error.message);

  const found = listRes.data ?? [];
  // A page past the end (an edited link, or fewer evaluations since): back to the first page.
  if (found.length === 0 && p.page > 1) redirect(href({ page: 1 }));
  const total = Number(found[0]?.total ?? 0);

  const s = summaryRes.data?.[0];
  const n = (v: number | null | undefined) => Number(v ?? 0);
  const all = n(s?.evaluations);
  const earlier = n(s?.superseded);
  const current = all - earlier;
  const needsReview = n(s?.needs_review);
  const disputed = n(s?.disputed);
  const approved = n(s?.approved);
  const adjusted = n(s?.adjusted);
  const reviewed = approved + adjusted;
  const tabCount: Partial<Record<EvaluationView, number>> = {
    current,
    needs_review: needsReview,
    disputed,
    reviewed,
    earlier,
  };

  const tz = orgTimeZone(org.country);
  const label = dateLabeller(tz);
  const spanText = daySpanText(tz);
  const names = new Map(people.map((x) => [x.id, x.name]));
  const rows: EvaluationTableRow[] = found.map((r) => {
    const info = stateInfo(r);
    const called = label(r.call_at);
    const evaluated = label(r.evaluated_at);
    const reviewedAt = r.reviewed_at ? label(r.reviewed_at) : null;
    return {
      id: r.evaluation_id,
      href: `/app/${org.slug}/calls/${r.call_id}`,
      shortId: r.short_id,
      callLabel: r.call_label,
      callDate: called.date,
      callStamp: called.stamp,
      agentName: r.agent_name,
      scorecard: r.scorecard_name
        ? `${r.scorecard_name}${r.scorecard_version ? ` · v${r.scorecard_version}` : ""}`
        : null,
      model: modelName(r.model),
      evaluatedDate: evaluated.date,
      evaluatedStamp: evaluated.stamp,
      aiPct: Number(r.ai_pct),
      finalPct: Number(r.final_pct),
      passed: r.passed,
      critical: r.critical,
      counts: r.state !== "superseded" && r.state !== "not_applied",
      stateLabel: info.label,
      stateDetail: info.detail,
      tone: info.tone,
      reviewer: r.reviewer_id
        ? (names.get(r.reviewer_id) ?? "A former member")
        : null,
      reviewedDate: reviewedAt?.date ?? null,
      reviewedStamp: reviewedAt?.stamp ?? null,
    };
  });

  const canReview = can(role, "reviews.score");
  const header = (
    <PageHeader
      title="AI evaluations"
      description="Each AI evaluation of a call: its score, what reviewers did with it, and earlier versions."
      actions={
        canReview && (
          <Button variant="outline" asChild>
            <Link href={`/app/${org.slug}/review`}>
              <ClipboardCheck /> Review queue
            </Link>
          </Button>
        )
      }
    />
  );
  const periodLine = (
    <p className="text-muted-foreground text-sm">
      Evaluations made{" "}
      <span className="text-foreground font-medium">
        {spanText(range.from, range.to)}
      </span>
    </p>
  );
  const scoped = Boolean(p.agent || p.scorecard);

  // Nothing evaluated in the period at all: say what to do instead of an empty table.
  if (all === 0 && !scoped) {
    const { count: waiting } = await supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .not("status", "in", "(uploading,scored,needs_review)");
    return (
      <>
        {header}
        <PageBody className="grid gap-4">
          {periodLine}
          <EmptyState
            icon={ClipboardCheck}
            title={`No AI evaluations in the ${period.label.toLowerCase()}`}
            description="Each call is evaluated against its scorecard once it has been prepared. Its evaluation appears here with the score, the evidence behind it and what reviewers did with it."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {(waiting ?? 0) > 0 && (
                  <Button asChild>
                    <Link href={`/app/${org.slug}/calls?list=waiting`}>
                      Open {plural(waiting ?? 0, "waiting call")}
                    </Link>
                  </Button>
                )}
                {can(role, "calls.upload") && (
                  <Button variant="outline" asChild>
                    <Link href={`/app/${org.slug}/calls/upload`}>
                      Upload calls
                    </Link>
                  </Button>
                )}
              </div>
            }
          />
        </PageBody>
      </>
    );
  }

  const filtered = hasFilters(p);
  // The figures count the period, agent and scorecard: their links drop search and result.
  const figureHref = (view: EvaluationView) =>
    href({ view, q: "", result: null });
  const sortHrefs = Object.fromEntries(
    EVALUATION_SORTS.map((key) => [key, href(sortChange(p, key))]),
  ) as Record<EvaluationSort, string>;
  const activeTab = VIEW_TAB[p.view];
  const narrow = NARROW_VIEWS[p.view];
  const clearHref = href({
    q: "",
    result: null,
    agent: null,
    scorecard: null,
  });

  return (
    <>
      {header}
      <PageBody className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <FilterBar
            basePath={base}
            label="Filter evaluations"
            keep={{
              p: p.period,
              view: p.view === "current" ? null : p.view,
              sort: p.sort === "date" ? null : p.sort,
              dir: p.dir === DEFAULT_DIR[p.sort] ? null : p.dir,
            }}
            search={{
              name: "q",
              label: "Search evaluations",
              placeholder: "Call ID, file, reference or agent",
              value: p.q,
            }}
            selects={[
              {
                name: "agent",
                label: "Agent",
                allLabel: "All agents",
                value: p.agent,
                options: (agentsRes.data ?? []).map((a) => ({
                  value: a.id,
                  label: a.archived
                    ? `${a.display_name} (archived)`
                    : a.display_name,
                })),
              },
              {
                name: "scorecard",
                label: "Scorecard",
                allLabel: "All scorecards",
                value: p.scorecard,
                options: (scorecardsRes.data ?? []).map((c) => ({
                  value: c.id,
                  label: c.archived ? `${c.name} (archived)` : c.name,
                })),
              },
              {
                name: "result",
                label: "Result",
                allLabel: "Any result",
                value: p.result,
                options: RESULT_OPTIONS.map((o) => ({ ...o })),
              },
            ]}
          />
          {periodLine}
        </div>

        <KpiGrid>
          <Kpi
            label="AI evaluations"
            value={fmt(current)}
            caption={
              earlier > 0
                ? `Plus ${plural(earlier, "earlier version")}`
                : "The evaluation that counts for each call"
            }
            href={figureHref("current")}
          />
          <Kpi
            label="AI unsure"
            value={fmt(needsReview)}
            tone={needsReview > 0 ? "review" : undefined}
            caption="Not reviewed yet"
            href={figureHref("needs_review")}
          />
          <Kpi
            label="Disputed"
            value={fmt(disputed)}
            tone={disputed > 0 ? "alert" : undefined}
            caption="Agent disputes waiting for a reviewer"
            href={figureHref("disputed")}
          />
          <Kpi
            label="Reviewed"
            value={fmt(reviewed)}
            caption={
              current > 0
                ? `${pct((reviewed / current) * 100)} of evaluations`
                : undefined
            }
            href={figureHref("reviewed")}
          />
          <Kpi
            label="AI agreement"
            value={reviewed > 0 ? pct((approved / reviewed) * 100) : "—"}
            caption={
              reviewed > 0
                ? `${fmt(adjusted)} of ${plural(reviewed, "review")} changed the AI's result`
                : "No reviews yet"
            }
            href={reviewed > 0 ? figureHref("adjusted") : undefined}
          />
        </KpiGrid>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <nav
            aria-label="Evaluation lists"
            className="bg-muted flex flex-wrap gap-1 rounded-lg p-1"
          >
            {EVALUATION_TABS.map((t) => (
              <Link
                key={t.key}
                href={href({ view: t.key })}
                aria-current={t.key === activeTab ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 text-sm",
                  t.key === activeTab
                    ? "bg-card text-foreground font-medium shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                {/* Counts leave out search and result, so they show only without them. */}
                {!p.q && !p.result && (
                  <span className="text-muted-foreground tabular-nums">
                    {" "}
                    {fmt(tabCount[t.key] ?? 0)}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          {narrow && (
            <Link
              href={href({ view: activeTab })}
              className="bg-brand-soft text-brand-ink hover:bg-brand-soft/70 inline-flex items-center gap-1.5 rounded-full py-1 pr-2 pl-3 text-sm"
            >
              {narrow}
              <X className="size-3.5" aria-hidden="true" />
              <span className="sr-only">Show all of this list</span>
            </Link>
          )}
          {filtered && (
            <p className="text-muted-foreground text-sm">
              {plural(total, "evaluation")} match ·{" "}
              <Link
                href={clearHref}
                className="hover:text-foreground underline-offset-4 hover:underline"
              >
                Clear filters
              </Link>
            </p>
          )}
        </div>

        <EvaluationsTable
          rows={rows}
          sort={p.sort}
          dir={p.dir}
          sortHrefs={sortHrefs}
          emptyMessage={
            filtered || scoped
              ? "No evaluations match these filters."
              : "No evaluations in this list for the period."
          }
        />
        <Pager
          page={p.page}
          pageSize={PAGE_SIZE}
          total={total}
          hrefFor={(page) => href({ page })}
        />
        <p className="text-muted-foreground max-w-3xl text-xs leading-relaxed">
          Every audit keeps its evaluation. Auditing a call again replaces the
          earlier evaluation, and a reviewer&apos;s changes are saved as a new
          version with their name and the time, so the AI&apos;s original result
          is never overwritten. Open a call to see its full history.
        </p>
      </PageBody>
    </>
  );
}
