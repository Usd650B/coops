import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { orgPeople } from "@/lib/reviews/people";
import {
  REVIEW_REASON_LABEL,
  REVIEW_REASON_PRIORITY,
} from "@/lib/reviews/review";
import type { ReviewReason } from "@/lib/supabase/database.types";
import { AssignSelect, SampleRateForm } from "./queue-controls";

export const metadata = { title: "Review queue" };

const TABS = [
  { key: "all", label: "All open" },
  { key: "mine", label: "Assigned to me" },
  { key: "disputes", label: "Disputes" },
] as const;

const REASON_CLASS: Record<ReviewReason, string> = {
  dispute: "bg-review-soft text-review",
  critical_miss: "bg-alert-soft text-alert",
  needs_review: "bg-review-soft text-review",
  manual: "bg-muted text-foreground",
  random_sample: "bg-muted text-muted-foreground",
};

function waited(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} days`;
}

export default async function ReviewQueuePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "reviews.score")) notFound();
  const user = await requireUser();
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const supabase = await createClient();

  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ data: items }, { count: reviewedWeek }, { data: recentReviews }, reviewers, { data: orgRow }] =
    await Promise.all([
      supabase
        .from("review_queue_items")
        .select("id, call_id, reason, assigned_to, note, created_at")
        .eq("org_id", org.id)
        .eq("status", "open")
        .order("created_at")
        .limit(1000),
      supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id)
        .gte("reviewed_at", weekAgo),
      supabase
        .from("evaluations")
        .select("id")
        .eq("org_id", org.id)
        .eq("kind", "human")
        .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
        .limit(500),
      orgPeople(org.id, "reviews.score"),
      supabase
        .from("organizations")
        .select("review_sample_pct")
        .eq("id", org.id)
        .maybeSingle(),
    ]);

  // One row per call: its reasons, the oldest wait, and who it's assigned to.
  type Row = {
    callId: string;
    reasons: ReviewReason[];
    assignedTo: string | null;
    since: string;
    note: string | null;
  };
  const byCall = new Map<string, Row>();
  for (const i of items ?? []) {
    const row = byCall.get(i.call_id) ?? {
      callId: i.call_id,
      reasons: [],
      assignedTo: null,
      since: i.created_at,
      note: null,
    };
    if (!row.reasons.includes(i.reason)) row.reasons.push(i.reason);
    row.assignedTo ??= i.assigned_to;
    if (i.created_at < row.since) row.since = i.created_at;
    if (i.reason === "dispute" || i.reason === "manual") row.note ??= i.note;
    byCall.set(i.call_id, row);
  }
  const all = [...byCall.values()];
  for (const r of all)
    r.reasons.sort((a, b) => REVIEW_REASON_PRIORITY[a] - REVIEW_REASON_PRIORITY[b]);
  const rank = (r: Row) => REVIEW_REASON_PRIORITY[r.reasons[0]!];
  all.sort((a, b) => rank(a) - rank(b) || a.since.localeCompare(b.since));
  const rows = all.filter((r) =>
    tab.key === "mine"
      ? r.assignedTo === user.id
      : tab.key === "disputes"
        ? r.reasons.includes("dispute")
        : true,
  );
  const counts = {
    all: all.length,
    mine: all.filter((r) => r.assignedTo === user.id).length,
    disputes: all.filter((r) => r.reasons.includes("dispute")).length,
  };

  const shown = rows.slice(0, 200);
  const callIds = shown.map((r) => r.callId);
  const { data: calls } = callIds.length
    ? await supabase
        .from("calls")
        .select("id, original_filename, agent_id, final_evaluation_id, duration_ms, occurred_at")
        .in("id", callIds)
    : { data: [] };
  const agentIds = [
    ...new Set((calls ?? []).flatMap((c) => (c.agent_id ? [c.agent_id] : []))),
  ];
  const evalIds = (calls ?? []).flatMap((c) =>
    c.final_evaluation_id ? [c.final_evaluation_id] : [],
  );
  const [{ data: agents }, { data: evals }] = await Promise.all([
    agentIds.length
      ? supabase.from("agents").select("id, display_name").in("id", agentIds)
      : Promise.resolve({ data: [] }),
    evalIds.length
      ? supabase
          .from("evaluations")
          .select("id, score_pct, passed, kind")
          .in("id", evalIds)
      : Promise.resolve({ data: [] }),
  ]);
  // Criteria reviewers scored in the last 30 days, with what the AI had said.
  const reviewIds = (recentReviews ?? []).map((e) => e.id);
  const { data: agreeRows } = reviewIds.length
    ? await supabase
        .from("criterion_scores")
        .select("verdict, ai_verdict, evaluation_id")
        .in("evaluation_id", reviewIds)
        .not("ai_verdict", "is", null)
    : { data: [] };
  const callById = new Map((calls ?? []).map((c) => [c.id, c]));
  const agentById = new Map((agents ?? []).map((a) => [a.id, a.display_name]));
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));

  const agreeTotal = agreeRows?.length ?? 0;
  const agreeMatch = (agreeRows ?? []).filter((r) => r.verdict === r.ai_verdict).length;
  const reviewedCalls = new Set((agreeRows ?? []).map((r) => r.evaluation_id)).size;
  const first = rows[0];

  return (
    <>
      <PageHeader
        title="Review queue"
        description="Calls that need a person to check the AI's score: disputes first, then critical misses, unsure scores and spot-checks."
        actions={
          first ? (
            <Button asChild>
              <Link href={`/app/${org.slug}/calls/${first.callId}?review=1`}>
                <ClipboardCheck /> Start reviewing
              </Link>
            </Button>
          ) : null
        }
      />
      <PageBody className="grid gap-6">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Stat label="Waiting for review" value={String(counts.all)}>
            {counts.disputes > 0 &&
              `${counts.disputes} disputed by agent${counts.disputes === 1 ? "" : "s"}`}
          </Stat>
          <Stat label="Reviewed in the last 7 days" value={String(reviewedWeek ?? 0)} />
          <Stat
            label="Reviewers agreed with the AI"
            value={
              agreeTotal ? `${Math.round((agreeMatch / agreeTotal) * 100)}%` : "—"
            }
          >
            {agreeTotal
              ? `of ${agreeTotal} criteria on ${reviewedCalls} reviewed call${reviewedCalls === 1 ? "" : "s"}, last 30 days`
              : "Shown once calls have been reviewed"}
          </Stat>
        </dl>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <nav
            aria-label="Queue filter"
            className="bg-muted flex w-fit gap-1 rounded-lg p-1"
          >
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={`/app/${org.slug}/review${t.key === "all" ? "" : `?tab=${t.key}`}`}
                aria-current={t.key === tab.key ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 text-sm whitespace-nowrap",
                  t.key === tab.key
                    ? "bg-card text-foreground font-medium shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                <span className="text-muted-foreground ml-1.5 tabular-nums">
                  {counts[t.key]}
                </span>
              </Link>
            ))}
          </nav>
          {can(role, "scorecards.manage") && (
            <SampleRateForm orgId={org.id} pct={orgRow?.review_sample_pct ?? 0} />
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={tab.key === "all" ? "Nothing waiting" : "Nothing here"}
            description={
              tab.key === "disputes"
                ? "When an agent disputes part of their score, it appears here first."
                : "Calls arrive here when the AI is unsure, a critical criterion is missed, an agent disputes a score, or a call is picked for a spot-check."
            }
          />
        ) : (
          <div className="bg-card overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Call</th>
                  <th className="px-4 py-2.5 font-medium">Why</th>
                  <th className="px-4 py-2.5 font-medium">Score</th>
                  <th className="px-4 py-2.5 font-medium">Waiting</th>
                  <th className="px-4 py-2.5 font-medium">Reviewer</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((r) => {
                  const call = callById.get(r.callId);
                  const ev = call?.final_evaluation_id
                    ? evalById.get(call.final_evaluation_id)
                    : null;
                  const agent = call?.agent_id ? agentById.get(call.agent_id) : null;
                  return (
                    <tr key={r.callId} className="align-top">
                      <td className="max-w-64 px-4 py-3">
                        <Link
                          href={`/app/${org.slug}/calls/${r.callId}`}
                          className="block truncate font-medium underline-offset-2 hover:underline"
                        >
                          {call?.original_filename ?? "Call"}
                        </Link>
                        <p className="text-muted-foreground text-xs">
                          {agent ?? "No agent"}
                          {call?.duration_ms ? ` · ${formatDuration(call.duration_ms)}` : ""}
                        </p>
                        {r.note && (
                          <p className="text-muted-foreground mt-1 line-clamp-2 text-xs italic">
                            &ldquo;{r.note}&rdquo;
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {r.reasons.map((reason) => (
                            <Badge key={reason} className={REASON_CLASS[reason]}>
                              {REVIEW_REASON_LABEL[reason]}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {ev ? (
                          <span className={ev.passed ? "text-pass" : "text-alert"}>
                            {Number(ev.score_pct)}%
                            <span className="text-muted-foreground ml-1 text-xs">
                              {ev.kind === "ai" ? "AI" : "reviewed"}
                            </span>
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="text-muted-foreground px-4 py-3 whitespace-nowrap">
                        {waited(r.since)}
                      </td>
                      <td className="px-4 py-3">
                        <AssignSelect
                          callId={r.callId}
                          assignee={r.assignedTo}
                          reviewers={reviewers}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/app/${org.slug}/calls/${r.callId}?review=1`}>
                            Review
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > shown.length && (
              <p className="text-muted-foreground border-t px-4 py-2 text-xs">
                Showing the first {shown.length} of {rows.length}.
              </p>
            )}
          </div>
        )}
      </PageBody>
    </>
  );
}

function Stat({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-card grid gap-1 rounded-xl border p-4">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {children && <dd className="text-muted-foreground text-xs">{children}</dd>}
    </div>
  );
}
