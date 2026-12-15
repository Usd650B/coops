import Link from "next/link";
import { ArrowRight, CircleAlert, ClipboardCheck, Loader2 } from "lucide-react";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/app/page-header";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { Button } from "@/components/ui/button";
import type { OrgRole } from "@/lib/supabase/database.types";
import { TIER_CHIP, TIER_TEXT, tierOf } from "@/lib/analytics/tiers";
import { GradeCallButton } from "../call-buttons";
import {
  FileHead,
  Meter,
  RailCard,
  RailStats,
  StepLayout,
} from "./pipeline-ui";

/**
 * Step 3 of the upload page: the AI audits each prepared call against the scorecard and the
 * reference documents. Shows progress, then each call's score with a link to the full audit.
 */
export async function AuditStep({
  orgId,
  orgSlug,
  role,
  batch,
  ids,
}: {
  orgId: string;
  orgSlug: string;
  role: OrgRole;
  batch: string | null;
  ids: string[];
}) {
  const supabase = await createClient();
  let query = supabase
    .from("calls")
    .select(
      "id, original_filename, status, duration_ms, grading_error, final_evaluation_id, agent:agents(display_name)",
    )
    .eq("org_id", orgId)
    .in("status", ["transcribed", "grading", "scored", "needs_review"])
    .order("created_at", { ascending: false })
    .limit(200);
  query = batch ? query.eq("batch_id", batch) : query.in("id", ids);
  const { data: calls } = await query;
  // On a batch, only calls someone sent to the audit (or that were audited) belong here.
  const rows = (calls ?? []).filter(
    (c) => c.status !== "transcribed" || c.grading_error,
  );

  const callIds = rows.map((c) => c.id);
  const { data: evals } = callIds.length
    ? await supabase
        .from("evaluations")
        .select(
          "id, call_id, score_pct, passed, auto_failed, needs_review, created_at",
        )
        .in("call_id", callIds)
        .neq("kind", "calibration")
        .order("created_at", { ascending: false })
    : { data: [] };
  const latest = new Map<string, NonNullable<typeof evals>[number]>();
  for (const e of evals ?? [])
    if (!latest.has(e.call_id)) latest.set(e.call_id, e);

  const auditing = rows.filter((c) => c.status === "grading");
  const done = rows.filter(
    (c) => c.status === "scored" || c.status === "needs_review",
  );
  const pcts = done
    .map((c) => latest.get(c.id))
    .filter(Boolean)
    .map((e) => Number(e!.score_pct));
  const average = pcts.length
    ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length)
    : null;
  const q = batch ? `&batch=${batch}` : "";
  const passed = done.filter((c) => latest.get(c.id)?.passed).length;
  const stuck = rows.length - done.length - auditing.length;
  const avgTier = tierOf(average);

  return (
    <>
      <AutoRefresh active={auditing.length > 0} seconds={6} />
      {rows.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No calls sent to the audit yet"
          description="Go back to preparation and press Audit once your calls are prepared."
          action={
            <Button asChild>
              <Link href={`/app/${orgSlug}/calls/upload?step=prepare${q}`}>
                Back to preparation
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <StepLayout
            rail={
              <RailCard title="Audit progress">
                <Meter
                  label="Audited"
                  value={done.length}
                  total={rows.length}
                  tone="pass"
                />
                <RailStats
                  items={[
                    {
                      label: "Average score",
                      value: average == null ? "—" : `${average}%`,
                      tone: avgTier ? TIER_TEXT[avgTier] : undefined,
                    },
                    {
                      label: "Passed",
                      value: done.length ? `${passed}/${done.length}` : "—",
                    },
                    { label: "Auditing", value: auditing.length },
                    {
                      label: "Didn't finish",
                      value: stuck,
                      tone: stuck ? "text-alert" : undefined,
                    },
                  ]}
                />
                <p
                  className="text-muted-foreground border-t pt-3 text-sm"
                  aria-live="polite"
                >
                  {auditing.length > 0
                    ? "The AI is auditing each call against your scorecard and documents. This page updates on its own."
                    : "Audited calls are in the Call library, and agents are ranked on them in the Leaderboard."}
                </p>
                <div className="grid gap-2">
                  <Button asChild>
                    <Link href={`/app/${orgSlug}/calls`}>
                      Open the Call library <ArrowRight />
                    </Link>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link href={`/app/${orgSlug}/leaderboard`}>
                      Leaderboard
                    </Link>
                  </Button>
                </div>
              </RailCard>
            }
            main={
              <section
                aria-labelledby="audit-calls"
                className="bg-card overflow-hidden rounded-xl border"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
                  <h2 id="audit-calls" className="text-[0.9375rem] font-medium">
                    Calls in the audit
                  </h2>
                  <span className="text-muted-foreground text-xs">
                    Excellent 85+, good 70–84, needs review 50–69, poor below 50
                  </span>
                </div>
                <ul className="divide-y">
                  {rows.map((c) => {
                    const e = latest.get(c.id);
                    const agent = (
                      c.agent as unknown as { display_name: string } | null
                    )?.display_name;
                    const scored =
                      (c.status === "scored" || c.status === "needs_review") &&
                      e;
                    const pct = e ? Math.round(Number(e.score_pct)) : null;
                    const tier = scored ? tierOf(pct) : null;
                    return (
                      <li
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                      >
                        <FileHead
                          name={c.original_filename}
                          meta={`${agent ?? "Unassigned agent"}, ${formatDuration(c.duration_ms)}`}
                          tone={
                            scored
                              ? e.passed
                                ? "pass"
                                : "alert"
                              : c.status === "grading"
                                ? "brand"
                                : "alert"
                          }
                        />
                        {scored ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {tier && (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums",
                                  TIER_CHIP[tier],
                                )}
                              >
                                {pct}%
                                <span className="font-normal">
                                  {e.auto_failed
                                    ? "Critical miss"
                                    : e.passed
                                      ? "Pass"
                                      : "Fail"}
                                </span>
                              </span>
                            )}
                            {e.needs_review && (
                              <span className="bg-review-soft text-review rounded-full px-2.5 py-1 text-xs font-medium">
                                Needs review
                              </span>
                            )}
                            <Button size="sm" variant="outline" asChild>
                              <Link href={`/app/${orgSlug}/calls/${c.id}`}>
                                Open audit <ArrowRight />
                              </Link>
                            </Button>
                          </div>
                        ) : c.status === "grading" ? (
                          <span className="bg-brand-soft text-brand-ink inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
                            <Loader2
                              className="size-3.5 animate-spin motion-reduce:animate-none"
                              aria-hidden="true"
                            />
                            Auditing
                          </span>
                        ) : (
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="text-alert inline-flex min-w-0 items-center gap-1.5 text-xs">
                              <CircleAlert
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {c.grading_error ?? "The audit didn't finish."}
                              </span>
                            </span>
                            {can(role, "reviews.score") && (
                              <GradeCallButton callId={c.id} />
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            }
          />
        </>
      )}
    </>
  );
}
