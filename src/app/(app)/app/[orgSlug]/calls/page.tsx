import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CheckCheck,
  Gauge,
  Headphones,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { formatDuration } from "@/lib/calls/files";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { orgTimeZone, orgUtcOffsetHours } from "@/lib/analytics/period";
import { dateLabeller } from "@/lib/dates";
import {
  CALL_SORTS,
  callListQuery,
  dayBounds,
  hasFilters,
  parseCallListParams,
  RESOLUTION_OPTIONS,
  sortChange,
  type CallList,
  type CallListParams,
  type CallSort,
} from "@/lib/calls/list-params";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { KpiCard, KpiStrip } from "@/components/app/kpi-strip";
import { IN_PROGRESS, languageName } from "@/components/app/call-status";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { Pager } from "@/components/app/pager";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CallStatus } from "@/lib/supabase/database.types";
import { CallFilters } from "./call-filters";
import { CallsTable, type CallTableRow } from "./calls-table";
import { SavedViews } from "./saved-views";

export const metadata = { title: "Call library" };

const PAGE_SIZE = 50;
/** Two lists: calls already audited, and every other call (waiting for its audit). */
const AUDITED: CallStatus[] = ["scored", "needs_review"];
const LISTS: { key: CallList; label: string }[] = [
  { key: "audited", label: "Audited" },
  { key: "waiting", label: "Waiting for audit" },
];

export default async function CallsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const viewAll = can(role, "calls.view_all");
  const p: CallListParams = parseCallListParams(sp);
  // Agents see only their own calls (row-level security); people filters don't apply.
  if (!viewAll) Object.assign(p, { agent: null, department: null, team: null });

  const basePath = `/app/${org.slug}/calls`;
  const href = (change: Partial<CallListParams> = {}) => {
    const query = callListQuery(p, change);
    return query ? `${basePath}?${query}` : basePath;
  };
  const bounds = dayBounds(p.from, p.to, orgUtcOffsetHours(org.country));

  const supabase = await createClient();
  const [
    pageRes,
    auditedRes,
    allRes,
    agentsRes,
    departmentsRes,
    teamsRes,
    viewsRes,
    missedNames,
    ruleRes,
    summaryRes,
    reviewRes,
  ] = await Promise.all([
    supabase.rpc("call_list", {
      p_org: org.id,
      p_list: p.list,
      p_q: p.q || null,
      p_from: bounds.from,
      p_to: bounds.to,
      p_agent: p.agent,
      p_department: p.department,
      p_team: p.team,
      p_status: p.status,
      p_language: p.language,
      p_compliance: p.compliance,
      p_missed: p.missed,
      p_rule: p.rule,
      p_resolution: p.resolution,
      p_sort: p.sort,
      p_desc: p.dir === "desc",
      p_limit: PAGE_SIZE,
      p_offset: (p.page - 1) * PAGE_SIZE,
    }),
    // How many calls each list holds, for the tab labels.
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .in("status", AUDITED),
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .neq("status", "uploading"),
    viewAll
      ? supabase
          .from("agents")
          .select("id, display_name, archived")
          .eq("org_id", org.id)
          .order("display_name")
          .limit(2000)
      : null,
    viewAll
      ? supabase
          .from("departments")
          .select("id, name")
          .eq("org_id", org.id)
          .order("name")
      : null,
    viewAll
      ? supabase
          .from("teams")
          .select("id, name, department_id")
          .eq("org_id", org.id)
          .order("name")
      : null,
    supabase
      .from("saved_filters")
      .select("id, name, query")
      .eq("org_id", org.id)
      .eq("page", "calls")
      .order("name"),
    // Names for the dashboard's drill-downs.
    p.missed ? criterionInfo(org.id) : null,
    p.rule
      ? supabase
          .from("compliance_rules")
          .select("title")
          .eq("org_id", org.id)
          .eq("key", p.rule)
          .maybeSingle()
      : null,
    // All-time figures for the headline cards.
    supabase.rpc("analytics_summary", {
      p_org: org.id,
      p_from: "2000-01-01T00:00:00.000Z",
      p_to: new Date(Date.now() + 86_400_000).toISOString(),
    }),
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("status", "needs_review"),
  ]);
  if (pageRes.error) throw new Error("Couldn't load the calls.");

  const found = pageRes.data ?? [];
  // A page past the end (after deletes, or an edited link): start again at the first page.
  if (found.length === 0 && p.page > 1) redirect(href({ page: 1 }));
  const total = Number(found[0]?.total ?? 0);

  const label = dateLabeller(orgTimeZone(org.country));
  const rows: CallTableRow[] = found.map((r) => {
    const when = label(r.call_at);
    const languages = [...new Set(r.languages.map(languageName))];
    return {
      id: r.id,
      shortId: r.short_id,
      name: r.external_ref ?? r.original_filename,
      status: r.status,
      date: when.date,
      stamp: when.stamp,
      duration: r.duration_ms == null ? null : formatDuration(r.duration_ms),
      language: languages.length ? languages.join(", ") : null,
      agentName: r.agent_name,
      department: r.department_name,
      scorePct: r.score_pct == null ? null : Number(r.score_pct),
      passed: r.passed,
      critical: Boolean(r.critical),
      reviewed: r.reviewed,
      compliance: r.compliance,
    };
  });

  const agentRows = agentsRes?.data ?? [];
  const filterAgents = agentRows.map((a) => ({
    id: a.id,
    name: a.archived ? `${a.display_name} (archived)` : a.display_name,
  }));
  const assignAgents = agentRows
    .filter((a) => !a.archived)
    .map((a) => ({ id: a.id, name: a.display_name }));
  const departments = departmentsRes?.data ?? [];
  const teams = (teamsRes?.data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    departmentId: t.department_id,
  }));
  const views = viewsRes.data ?? [];
  // The dashboard's drill-downs have no list of their own: each shows as a chip that removes it.
  const drillDowns = [
    p.missed && {
      key: "missed",
      label: `Missed: ${missedNames ? criterionLabel(missedNames, p.missed) : p.missed}`,
      href: href({ missed: null, page: 1 }),
    },
    p.rule && {
      key: "rule",
      label: `Rule failed: ${ruleRes?.data?.title ?? p.rule.replace(/_/g, " ")}`,
      href: href({ rule: null, page: 1 }),
    },
    p.resolution && {
      key: "resolution",
      label:
        RESOLUTION_OPTIONS.find((o) => o.value === p.resolution)?.label ??
        p.resolution,
      href: href({ resolution: null, page: 1 }),
    },
  ].filter((d): d is { key: string; label: string; href: string } =>
    Boolean(d),
  );
  const currentQuery = callListQuery({ ...p, page: 1 });
  const sortHrefs = Object.fromEntries(
    CALL_SORTS.map((s) => [s, href(sortChange(p, s))]),
  ) as Record<CallSort, string>;
  const filtered = hasFilters(p);
  const clearHref = href({
    q: "",
    from: null,
    to: null,
    agent: null,
    department: null,
    team: null,
    status: null,
    language: null,
    compliance: null,
    missed: null,
    rule: null,
    resolution: null,
    page: 1,
  });

  const auditedCount = auditedRes.count ?? 0;
  const allCount = allRes.count ?? 0;
  const avgScore =
    summaryRes.data?.[0]?.avg_pct != null
      ? Number(summaryRes.data[0].avg_pct)
      : null;
  const needsReview = reviewRes.count ?? 0;
  const listCount: Record<CallList, number> = {
    audited: auditedCount,
    waiting: Math.max(0, allCount - auditedCount),
  };
  const canUpload = can(role, "calls.upload");
  const uploadButton = canUpload && (
    <Button asChild>
      <Link href={`${basePath}/upload`}>
        <Upload /> Upload calls
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Call library"
        description={
          viewAll
            ? "Every call that went through the audit pipeline, with its QA score and compliance result."
            : "Your recorded calls and their scores."
        }
        actions={uploadButton}
      />
      <AutoRefresh active={rows.some((r) => IN_PROGRESS.includes(r.status))} />
      <PageBody className="grid gap-4">
        {allCount === 0 ? (
          <EmptyState
            icon={Headphones}
            title={viewAll ? "Upload your first calls" : "No calls yet"}
            description={
              viewAll
                ? "Drop in recordings, whole folders or ZIP files. Each call is prepared (agent and caller separated, Swahili and English) and scored against your scorecard."
                : "Calls assigned to you will appear here once your QA team uploads them."
            }
            action={uploadButton}
          />
        ) : (
          <>
            <KpiStrip>
              <KpiCard
                label="Total recordings"
                value={allCount.toLocaleString("en")}
                icon={Headphones}
                hint={`${listCount.waiting.toLocaleString("en")} waiting for audit`}
                href={href({ list: "waiting", page: 1 })}
              />
              <KpiCard
                label="Audited"
                value={listCount.audited.toLocaleString("en")}
                icon={CheckCheck}
                tone="pass"
                hint="Scored against your scorecard"
                href={href({ list: "audited", page: 1 })}
              />
              <KpiCard
                label="Average score"
                value={
                  avgScore == null
                    ? "—"
                    : `${avgScore.toLocaleString("en", { maximumFractionDigits: 1 })}%`
                }
                icon={Gauge}
                hint="All audited calls, lowest first"
                href={href({
                  list: "audited",
                  sort: "score",
                  dir: "asc",
                  page: 1,
                })}
              />
              <KpiCard
                label="Needs review"
                value={needsReview.toLocaleString("en")}
                icon={TriangleAlert}
                tone={needsReview > 0 ? "review" : undefined}
                hint="Flagged for a reviewer"
                href={href({
                  list: "audited",
                  status: "needs_review",
                  page: 1,
                })}
              />
            </KpiStrip>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav
                aria-label="Call lists"
                className="bg-muted flex flex-wrap gap-1 rounded-lg p-1"
              >
                {LISTS.map((l) => (
                  <Link
                    key={l.key}
                    href={href({ list: l.key, page: 1 })}
                    aria-current={l.key === p.list ? "page" : undefined}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm",
                      l.key === p.list
                        ? "bg-card text-foreground font-medium shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {l.label}{" "}
                    <span className="text-muted-foreground tabular-nums">
                      {listCount[l.key].toLocaleString("en")}
                    </span>
                  </Link>
                ))}
              </nav>
              <SavedViews
                orgId={org.id}
                basePath={basePath}
                views={views}
                currentQuery={currentQuery}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <CallFilters
                key={currentQuery}
                basePath={basePath}
                params={p}
                agents={filterAgents}
                departments={departments}
                teams={teams}
                showPeople={viewAll}
              />
              {filtered && (
                <Link
                  href={clearHref}
                  className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
                >
                  Clear filters
                </Link>
              )}
            </div>
            {drillDowns.length > 0 && (
              <ul
                aria-label="Also showing only"
                className="-mt-1 flex flex-wrap items-center gap-2"
              >
                {drillDowns.map((d) => (
                  <li key={d.key}>
                    <Link
                      href={d.href}
                      className="bg-brand-soft text-brand-ink hover:bg-brand-soft/70 inline-flex items-center gap-1.5 rounded-full py-1 pr-2 pl-3 text-sm"
                    >
                      {d.label}
                      <X className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">Remove this filter</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <CallsTable
              key={`${currentQuery}|${p.page}`}
              orgId={org.id}
              orgSlug={org.slug}
              list={p.list}
              rows={rows}
              total={total}
              sort={p.sort}
              dir={p.dir}
              sortHrefs={sortHrefs}
              can={{
                audit: can(role, "reviews.score"),
                upload: canUpload,
                remove: can(role, "org.manage"),
                export: can(role, "exports.create"),
                viewAll,
              }}
              agents={assignAgents}
              emptyMessage={
                filtered
                  ? "No calls match these filters."
                  : p.list === "audited"
                    ? "No audited calls yet."
                    : "No calls waiting for an audit."
              }
            />
            <Pager
              page={p.page}
              pageSize={PAGE_SIZE}
              total={total}
              hrefFor={(n) => href({ page: n })}
            />
          </>
        )}
      </PageBody>
    </>
  );
}
