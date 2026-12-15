import Link from "next/link";
import {
  CheckCircle2,
  CircleAlert,
  Clock,
  Headphones,
  Loader2,
} from "lucide-react";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/app/page-header";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { Button } from "@/components/ui/button";
import type { CallStatus, OrgRole } from "@/lib/supabase/database.types";
import { CallAudio } from "../[callId]/call-audio";
import { RetryCallButton } from "../call-buttons";
import { StartAuditButton } from "./flow-buttons";
import {
  FileHead,
  Meter,
  RailCard,
  RailStats,
  StepLayout,
} from "./pipeline-ui";

/**
 * Uploaded calls that haven't been audited yet: the default view without a batch. Calls still
 * "uploading" are left out: their file never arrived, and they are cleaned up on their own.
 */
export const WAITING: CallStatus[] = [
  "queued",
  "transcribing",
  "transcribed",
  "failed",
];
const PREPARING: CallStatus[] = ["queued", "transcribing"];

/**
 * Step 2 of the upload page. Coops separates the speakers (agent and customer) and transcribes
 * each call; meanwhile the user can listen to it. Prepared calls go on to the audit (step 3).
 */
export async function PrepareStep({
  orgId,
  orgSlug,
  role,
  batch,
}: {
  orgId: string;
  orgSlug: string;
  role: OrgRole;
  batch: string | null;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("calls")
    .select(
      "id, original_filename, status, duration_ms, storage_path, audio_deleted_at, failure_reason, grading_error, agent:agents(display_name)",
    )
    .eq("org_id", orgId)
    .eq("source", "upload")
    .order("created_at", { ascending: false })
    .limit(100);
  query = batch
    ? query.eq("batch_id", batch).neq("status", "uploading")
    : query.in("status", WAITING);
  const { data: calls } = await query;
  const rows = calls ?? [];

  const preparing = rows.filter((c) => PREPARING.includes(c.status));
  const ready = rows.filter((c) => c.status === "transcribed");
  const audited = rows.filter((c) =>
    ["grading", "scored", "needs_review"].includes(c.status),
  );

  if (rows.length === 0)
    return (
      <EmptyState
        icon={Headphones}
        title="Nothing waiting for preparation"
        description="Upload calls and they appear here while they are prepared."
        action={
          <Button asChild>
            <Link href={`/app/${orgSlug}/calls/upload`}>Upload calls</Link>
          </Button>
        }
      />
    );

  const failed = rows.filter((c) => c.status === "failed");
  const inStep = rows.length - audited.length;
  const message =
    ready.length === 0
      ? "The audit opens once a call is prepared."
      : preparing.length > 0
        ? `${ready.length} ready. Calls still preparing can be audited later from here.`
        : ready.length < inStep
          ? `${ready.length} ready. Calls that couldn't be prepared are left out.`
          : "Every call is prepared. The AI audits each one against your scorecard and documents.";

  return (
    <>
      <AutoRefresh active={preparing.length > 0} seconds={6} />
      <StepLayout
        rail={
          <RailCard title="Preparation progress">
            <Meter label="Prepared" value={ready.length} total={inStep} />
            <RailStats
              items={[
                { label: "Preparing", value: preparing.length },
                {
                  label: "Ready",
                  value: ready.length,
                  tone: ready.length ? "text-pass" : undefined,
                },
                {
                  label: "Couldn't prepare",
                  value: failed.length,
                  tone: failed.length ? "text-alert" : undefined,
                },
                { label: "Sent to audit", value: audited.length },
              ]}
            />
            <p
              className="text-muted-foreground border-t pt-3 text-sm"
              aria-live="polite"
            >
              {message}
              {preparing.length > 0 && " Usually a minute or two per call."}
            </p>
            {can(role, "reviews.score") ? (
              <StartAuditButton
                orgId={orgId}
                orgSlug={orgSlug}
                callIds={ready.map((c) => c.id)}
                batchId={batch}
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                A QA analyst or admin starts the audit.
              </p>
            )}
            {audited.length > 0 && (
              <Link
                href={`/app/${orgSlug}/calls/upload?step=audit&${
                  batch
                    ? `batch=${batch}`
                    : `ids=${audited.map((c) => c.id).join(",")}`
                }`}
                className="text-brand-ink text-sm underline-offset-2 hover:underline"
              >
                See the audit for calls already sent
              </Link>
            )}
          </RailCard>
        }
        main={
          <section
            aria-labelledby="prep-calls"
            className="bg-card overflow-hidden rounded-xl border"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
              <h2 id="prep-calls" className="text-[0.9375rem] font-medium">
                Calls in preparation
              </h2>
              <span className="text-muted-foreground text-xs">
                Listen while they are transcribed
              </span>
            </div>
            <ul className="divide-y">
              {rows.map((c) => {
                const agent = (
                  c.agent as unknown as { display_name: string } | null
                )?.display_name;
                const canPlay = Boolean(c.storage_path) && !c.audio_deleted_at;
                return (
                  <li key={c.id} className="grid gap-3 px-4 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <FileHead
                        name={c.original_filename}
                        meta={`${agent ?? "Unassigned agent"}, ${formatDuration(c.duration_ms)}`}
                        tone={
                          c.status === "transcribed"
                            ? "pass"
                            : c.status === "failed"
                              ? "alert"
                              : PREPARING.includes(c.status)
                                ? "brand"
                                : "muted"
                        }
                      />
                      <PrepState
                        status={c.status}
                        reason={c.failure_reason ?? c.grading_error}
                      />
                    </div>
                    {canPlay && (
                      <div className="sm:pl-12">
                        <CallAudio callId={c.id} durationMs={c.duration_ms} />
                      </div>
                    )}
                    {c.status === "failed" && can(role, "calls.upload") && (
                      <div className="sm:pl-12">
                        <RetryCallButton callId={c.id} />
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
  );
}

function PrepState({
  status,
  reason,
}: {
  status: CallStatus;
  reason: string | null;
}) {
  const base =
    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium";
  if (status === "transcribed")
    return (
      <span className={cn(base, "bg-pass-soft text-pass")}>
        <CheckCircle2 className="size-3.5" aria-hidden="true" /> Ready to audit
      </span>
    );
  if (status === "transcribing")
    return (
      <span className={cn(base, "bg-brand-soft text-brand-ink")}>
        <Loader2
          className="size-3.5 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        Transcribing
      </span>
    );
  if (status === "failed")
    return (
      <span
        className={cn(base, "bg-alert-soft text-alert max-w-full")}
        title={reason ?? undefined}
      >
        <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{reason ?? "Couldn't be prepared"}</span>
      </span>
    );
  if (["grading", "scored", "needs_review"].includes(status))
    return (
      <span className={cn(base, "bg-muted text-muted-foreground")}>
        <CheckCircle2 className="size-3.5" aria-hidden="true" /> Sent to the
        audit
      </span>
    );
  return (
    <span className={cn(base, "bg-muted text-muted-foreground")}>
      <Clock className="size-3.5" aria-hidden="true" /> Waiting to prepare
    </span>
  );
}
