import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleAlert, ClipboardCheck, Loader2 } from "lucide-react";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { CallFlowSteps } from "@/components/app/call-flow-steps";
import { Button } from "@/components/ui/button";
import { GradeCallButton } from "../call-buttons";

export const metadata = { title: "Audit" };

const uuid = z.string().uuid();

/**
 * Step 3 for uploaded calls: the AI audits each prepared call against the scorecard and the
 * reference documents. Shows progress, then each call's score with a link to the full audit.
 */
export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ batch?: string; ids?: string }>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const { organization: org, role } = await requireOrg(orgSlug);
  const batch = uuid.safeParse(sp.batch).success ? sp.batch! : null;
  const ids = (sp.ids ?? "")
    .split(",")
    .filter((id) => uuid.safeParse(id).success)
    .slice(0, 200);
  if (!batch && ids.length === 0) redirect(`/app/${org.slug}/calls`);

  const supabase = await createClient();
  let query = supabase
    .from("calls")
    .select(
      "id, original_filename, status, duration_ms, grading_error, final_evaluation_id, agent:agents(display_name)",
    )
    .eq("org_id", org.id)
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
  const q = batch ? `?batch=${batch}` : "";

  return (
    <>
      <AutoRefresh active={auditing.length > 0} seconds={6} />
      <PageHeader
        title="Audit"
        description="The AI checks each call against your scorecard and your reference documents, and scores it."
      />
      <PageBody className="grid max-w-4xl gap-6">
        <CallFlowSteps current="audit" orgSlug={org.slug} query={q} />

        {rows.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No calls sent to the audit yet"
            description="Go back to preparation and press Audit once your calls are prepared."
            action={
              <Button asChild>
                <Link href={`/app/${org.slug}/calls/prepare${q}`}>
                  Back to preparation
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat
                label="Audited"
                value={`${done.length} of ${rows.length}`}
              />
              <Stat
                label="Average score"
                value={average == null ? "—" : `${average}%`}
              />
              <Stat
                label="Passed"
                value={
                  done.length
                    ? `${done.filter((c) => latest.get(c.id)?.passed).length} of ${done.length}`
                    : "—"
                }
              />
            </div>

            <ul className="bg-card divide-y rounded-xl border">
              {rows.map((c) => {
                const e = latest.get(c.id);
                const agent = (
                  c.agent as unknown as { display_name: string } | null
                )?.display_name;
                const scored =
                  (c.status === "scored" || c.status === "needs_review") && e;
                return (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <p className="truncate font-medium">
                        {c.original_filename}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {agent ?? "Unassigned agent"} ·{" "}
                        {formatDuration(c.duration_ms)}
                      </p>
                    </div>
                    {scored ? (
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums",
                            e.passed
                              ? "bg-pass-soft text-pass"
                              : "bg-alert-soft text-alert",
                          )}
                        >
                          {Math.round(Number(e.score_pct))}% ·{" "}
                          {e.auto_failed
                            ? "Critical miss"
                            : e.passed
                              ? "Pass"
                              : "Fail"}
                        </span>
                        {e.needs_review && (
                          <span className="bg-review-soft text-review rounded-full px-2.5 py-1 text-xs font-medium">
                            Needs review
                          </span>
                        )}
                        <Button size="sm" asChild>
                          <Link href={`/app/${org.slug}/calls/${c.id}`}>
                            Open audit <ArrowRight />
                          </Link>
                        </Button>
                      </div>
                    ) : c.status === "grading" ? (
                      <span className="bg-accent text-accent-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
                        <Loader2
                          className="size-3.5 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                        Auditing against your documents
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-alert inline-flex items-center gap-1.5 text-xs">
                          <CircleAlert
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          {c.grading_error ?? "The audit didn't finish."}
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

            {auditing.length === 0 && (
              <p className="text-sm">
                <Link
                  href={`/app/${org.slug}/reports`}
                  className="text-brand-ink underline-offset-2 hover:underline"
                >
                  See all results in Reports
                </Link>
              </p>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
