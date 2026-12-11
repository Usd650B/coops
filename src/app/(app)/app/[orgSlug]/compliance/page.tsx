import Link from "next/link";
import { redirect } from "next/navigation";
import { Pencil, PlayCircle, ShieldCheck, X } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { orgPeople } from "@/lib/reviews/people";
import { pagePeriod } from "@/lib/analytics/period-server";
import { delta, num, orgTimeZone, rate } from "@/lib/analytics/period";
import { CATEGORY_LABELS, STATUS_LABELS } from "@/lib/compliance/findings";
import type {
  ComplianceSeverity,
  ComplianceStatus,
} from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Kpi, KpiGrid, count, pct } from "@/components/app/kpi";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { Pager } from "@/components/app/pager";
import {
  FindingStatusBadge,
  ReviewBadge,
  SeverityBadge,
} from "@/components/app/compliance-badges";
import { cn } from "@/lib/utils";
import {
  NewRuleButton,
  RuleDialog,
  RuleSwitch,
  StarterRulesDialog,
} from "./rule-forms";
import { FindingReview } from "./finding-review";

export const metadata = { title: "Compliance" };

const VIEWS = [
  { key: "review", label: "Needs review" },
  { key: "failed", label: "Failed" },
  { key: "unclear", label: "Unclear" },
  { key: "reviewed", label: "Reviewed" },
  { key: "all", label: "All results" },
] as const;
type View = (typeof VIEWS)[number]["key"];
const PAGE_SIZE = 25;
const SEVERITY_ORDER: ComplianceSeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
];
const VERDICT_LABELS: Record<ComplianceStatus, string> = {
  fail: "breach",
  pass: "no breach",
  not_applicable: "doesn't apply",
  unclear: "unclear",
};

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default async function CompliancePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    p?: string;
    view?: string;
    rule?: string;
    page?: string;
  }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.view_all")) redirect(`/app/${org.slug}`);
  const canManage = can(role, "scorecards.manage");
  const canReview = can(role, "reviews.score");
  const period = await pagePeriod(sp.p);
  const view: View = VIEWS.some((v) => v.key === sp.view)
    ? (sp.view as View)
    : "review";
  const ruleFilter =
    sp.rule && /^[a-z0-9][a-z0-9_]{0,63}$/.test(sp.rule) ? sp.rule : null;
  const page = Math.max(1, Math.min(200, Number(sp.page) || 1));
  const supabase = await createClient();
  const range = { p_org: org.id, p_from: period.from, p_to: period.to };

  const [
    { data: rules },
    { data: overview },
    { data: previous },
    { data: summary },
    { data: findings },
    people,
  ] = await Promise.all([
    supabase
      .from("compliance_rules")
      .select(
        "id, key, title, description, category, severity, recommended_action, fails_call, active",
      )
      .eq("org_id", org.id)
      .order("created_at"),
    supabase.rpc("compliance_overview", range),
    supabase.rpc("compliance_overview", {
      p_org: org.id,
      p_from: period.prevFrom,
      p_to: period.from,
    }),
    supabase.rpc("compliance_summary", range),
    supabase.rpc("compliance_findings_page", {
      ...range,
      p_view: view,
      p_rule: ruleFilter,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    orgPeople(org.id),
  ]);

  const cur = overview?.[0];
  const prev = previous?.[0];
  const passRate = (o: typeof cur) =>
    o
      ? rate(
          num(o.checked_calls)! - num(o.breached_calls)!,
          num(o.checked_calls)!,
        )
      : null;
  const curRate = passRate(cur);
  const prevRate = passRate(prev);
  const previousLabel = `previous ${period.days} days`;
  const statsByKey = new Map((summary ?? []).map((r) => [r.rule_key, r]));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const timeZone = orgTimeZone(org.country);
  const when = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  const total = num(findings?.[0]?.total) ?? 0;

  const sortedRules = [...(rules ?? [])].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      a.title.localeCompare(b.title),
  );
  const filteredRule = ruleFilter
    ? (rules ?? []).find((r) => r.key === ruleFilter)
    : null;

  const base = `/app/${org.slug}/compliance`;
  const href = (q: { view?: View; rule?: string | null; page?: number }) => {
    const u = new URLSearchParams();
    if (sp.p) u.set("p", sp.p);
    const v = q.view ?? view;
    if (v !== "review") u.set("view", v);
    const r = q.rule === undefined ? ruleFilter : q.rule;
    if (r) u.set("rule", r);
    if (q.page && q.page > 1) u.set("page", String(q.page));
    const s = u.toString();
    return `${base}${s ? `?${s}` : ""}#findings`;
  };

  return (
    <>
      <PageHeader
        title="Compliance"
        description={`Rules every audited call is checked against, how often they were met in the ${period.label.toLowerCase()}, and results waiting for a reviewer.`}
        actions={
          canManage && (
            <>
              <StarterRulesDialog
                orgId={org.id}
                existingKeys={(rules ?? []).map((r) => r.key)}
              />
              <NewRuleButton orgId={org.id} />
            </>
          )
        }
      />
      <PageBody className="grid gap-8">
        <KpiGrid>
          <Kpi
            label="Compliance pass rate"
            value={pct(curRate)}
            change={{
              value: delta(curRate, prevRate),
              unit: "pts",
              good: "up",
            }}
            previousLabel={previousLabel}
            caption={
              cur && num(cur.checked_calls)
                ? `${count(num(cur.checked_calls))} calls checked`
                : "No calls checked yet"
            }
            href={`${base}${sp.p ? `?p=${encodeURIComponent(sp.p)}` : ""}#rules`}
          />
          <Kpi
            label="Calls with a breach"
            value={count(num(cur?.breached_calls) ?? 0)}
            change={{
              value: prev
                ? delta(num(cur?.breached_calls), num(prev.breached_calls))
                : null,
              unit: "",
              good: "down",
            }}
            previousLabel={previousLabel}
            href={href({ view: "failed", rule: null })}
          />
          <Kpi
            label="Critical failures"
            value={count(num(cur?.critical_calls) ?? 0)}
            change={{
              value: prev
                ? delta(num(cur?.critical_calls), num(prev.critical_calls))
                : null,
              unit: "",
              good: "down",
            }}
            previousLabel={previousLabel}
            caption="Missed critical criteria or rules that fail the call"
            tone={num(cur?.critical_calls) ? "alert" : undefined}
          />
          <Kpi
            label="Waiting for review"
            value={count(num(cur?.open_reviews) ?? 0)}
            caption="Failed, unclear or low-confidence results"
            tone={num(cur?.open_reviews) ? "review" : undefined}
            href={href({ view: "review", rule: null })}
          />
          <Kpi
            label="Unclear results"
            value={count(num(cur?.unclear_checks) ?? 0)}
            caption="The recording didn't show either way"
            href={href({ view: "unclear", rule: null })}
          />
        </KpiGrid>

        {/* Rules */}
        <section id="rules" className="grid scroll-mt-20 gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Rules</h2>
              <p className="text-muted-foreground text-sm">
                Checked on every audited call, unless a scorecard names its own
                set. Switching a rule off keeps its past results.
              </p>
            </div>
          </div>
          {sortedRules.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No compliance rules yet"
              description={
                canManage
                  ? "Add the rules your agents must follow, such as verifying identity or quoting fees correctly. Each audited call is then checked against them."
                  : "An admin or QA lead can add the rules agents must follow."
              }
              action={
                canManage && (
                  <div className="flex flex-wrap justify-center gap-2">
                    <StarterRulesDialog
                      orgId={org.id}
                      existingKeys={[]}
                      variant="default"
                    />
                    <NewRuleButton orgId={org.id} />
                  </div>
                )
              }
            />
          ) : (
            <Table label="Compliance rules">
              <THead>
                <tr>
                  <TH>Rule</TH>
                  <TH>Severity</TH>
                  <TH align="right">Checked</TH>
                  <TH align="right">Pass rate</TH>
                  <TH align="right">Failures</TH>
                  <TH align="right">To review</TH>
                  <TH>On</TH>
                  {canManage && (
                    <TH>
                      <span className="sr-only">Edit</span>
                    </TH>
                  )}
                </tr>
              </THead>
              <TBody>
                {sortedRules.map((r) => {
                  const st = statsByKey.get(r.key);
                  const passed = num(st?.passed) ?? 0;
                  const failed = num(st?.failed) ?? 0;
                  const ruleRate = rate(passed, passed + failed);
                  const openReviews = num(st?.open_reviews) ?? 0;
                  return (
                    <TR
                      key={r.id}
                      className={cn(!r.active && "text-muted-foreground")}
                    >
                      <TD className="max-w-[28rem]">
                        <p
                          className={cn(
                            "font-medium",
                            r.active && "text-foreground",
                          )}
                        >
                          {r.title}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {CATEGORY_LABELS[r.category]}
                          {r.fails_call ? " · a breach fails the call" : ""}
                        </p>
                      </TD>
                      <TD>
                        <SeverityBadge severity={r.severity} />
                      </TD>
                      <TD align="right">{count(num(st?.checked) ?? 0)}</TD>
                      <TD align="right">{pct(ruleRate)}</TD>
                      <TD align="right">
                        {failed > 0 ? (
                          <Link
                            href={href({ view: "failed", rule: r.key })}
                            className="text-alert font-medium hover:underline"
                          >
                            {count(failed)}
                          </Link>
                        ) : (
                          "0"
                        )}
                      </TD>
                      <TD align="right">
                        {openReviews > 0 ? (
                          <Link
                            href={href({ view: "review", rule: r.key })}
                            className="text-review font-medium hover:underline"
                          >
                            {count(openReviews)}
                          </Link>
                        ) : (
                          "0"
                        )}
                      </TD>
                      <TD>
                        {canManage ? (
                          <RuleSwitch
                            orgId={org.id}
                            ruleId={r.id}
                            title={r.title}
                            active={r.active}
                          />
                        ) : r.active ? (
                          "Yes"
                        ) : (
                          "No"
                        )}
                      </TD>
                      {canManage && (
                        <TD className="w-10">
                          <RuleDialog
                            orgId={org.id}
                            rule={{
                              id: r.id,
                              title: r.title,
                              description: r.description,
                              category: r.category,
                              severity: r.severity,
                              recommendedAction: r.recommended_action,
                              failsCall: r.fails_call,
                              active: r.active,
                            }}
                            trigger={
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Edit ${r.title}`}
                              >
                                <Pencil />
                              </Button>
                            }
                          />
                        </TD>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </section>

        {/* Findings */}
        <section id="findings" className="grid scroll-mt-20 gap-3">
          <div className="grid gap-1">
            <h2 className="text-base font-semibold">Results on calls</h2>
            <p className="text-muted-foreground text-sm">
              The AI&apos;s result for each rule on each audited call, with its
              reason. Open the call to listen at the moment it refers to.
              Reviewing keeps the AI&apos;s result and records your decision.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b">
            <nav
              aria-label="Results"
              className="-mb-px flex gap-1 overflow-x-auto"
            >
              {VIEWS.map((v) => (
                <Link
                  key={v.key}
                  href={href({ view: v.key, page: 1 })}
                  aria-current={v.key === view ? "page" : undefined}
                  className={cn(
                    "border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                    v.key === view
                      ? "border-foreground text-foreground"
                      : "text-muted-foreground hover:text-foreground border-transparent",
                  )}
                >
                  {v.label}
                </Link>
              ))}
            </nav>
            {filteredRule && (
              <Link
                href={href({ rule: null, page: 1 })}
                className="bg-muted hover:bg-muted/70 ml-auto mb-1.5 inline-flex max-w-72 items-center gap-1 rounded-full px-2.5 py-1 text-xs"
              >
                <span className="truncate">{filteredRule.title}</span>
                <X className="size-3 shrink-0" aria-label="Show every rule" />
              </Link>
            )}
          </div>

          {(findings ?? []).length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              {view === "review"
                ? `Nothing is waiting for review in the ${period.label.toLowerCase()}.`
                : `No results to show for the ${period.label.toLowerCase()}.`}
            </p>
          ) : (
            <ul className="bg-card divide-y rounded-lg border">
              {(findings ?? []).map((f) => (
                <li
                  key={f.id}
                  className="grid gap-3 px-4 py-3 lg:grid-cols-[1fr_220px_auto] lg:items-start"
                >
                  <div className="grid min-w-0 gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{f.rule_title}</span>
                      <SeverityBadge severity={f.severity} />
                      <FindingStatusBadge status={f.status} />
                      {f.confidence != null && (
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {Math.round(Number(f.confidence) * 100)}% confident
                        </span>
                      )}
                    </div>
                    {f.reasoning && (
                      <p className="text-muted-foreground text-sm">
                        {f.reasoning}
                      </p>
                    )}
                    {f.review_status && f.review_status !== "open" && (
                      <p className="text-sm">
                        <span className="font-medium">
                          Reviewer:{" "}
                          {VERDICT_LABELS[f.reviewed_status ?? f.status]}
                        </span>
                        <span className="text-muted-foreground">
                          {f.reviewed_status
                            ? ` (the AI said ${STATUS_LABELS[f.status].toLowerCase()})`
                            : " (agrees with the AI)"}{" "}
                          ·{" "}
                          {f.reviewed_by
                            ? (nameOf.get(f.reviewed_by) ?? "a former member")
                            : "a reviewer"}
                          {f.reviewed_at
                            ? `, ${when.format(new Date(f.reviewed_at))}`
                            : ""}
                          {f.review_note ? `: ${f.review_note}` : ""}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="text-sm">
                    <p className="font-medium">{f.agent_name ?? "No agent"}</p>
                    <p className="text-muted-foreground text-xs">
                      {when.format(new Date(f.call_at))}
                    </p>
                    <Link
                      href={`/app/${org.slug}/calls/${f.call_id}${f.start_ms != null ? `?t=${Math.floor(f.start_ms / 1000)}` : ""}`}
                      className="text-foreground mt-1 inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                    >
                      <PlayCircle className="size-3.5" aria-hidden />
                      {f.start_ms != null
                        ? `Open call at ${clock(f.start_ms)}`
                        : "Open call"}
                    </Link>
                  </div>
                  <div className="lg:justify-self-end">
                    {canReview ? (
                      <FindingReview
                        findingId={f.id}
                        ruleTitle={f.rule_title}
                        aiStatus={f.status}
                        reviewedStatus={f.reviewed_status}
                        reviewStatus={f.review_status}
                      />
                    ) : f.review_status === "open" ? (
                      <ReviewBadge review="open" />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            hrefFor={(n) => href({ page: n })}
          />
        </section>
      </PageBody>
    </>
  );
}
