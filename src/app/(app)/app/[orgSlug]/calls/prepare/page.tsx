import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CheckCircle2,
  CircleAlert,
  Clock,
  Headphones,
  Loader2,
} from "lucide-react";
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
import type { CallStatus } from "@/lib/supabase/database.types";
import { CallAudio } from "../[callId]/call-audio";
import { RetryCallButton } from "../call-buttons";
import { StartAuditButton } from "../flow-buttons";

export const metadata = { title: "Preparation" };

/**
 * Uploaded calls that haven't been audited yet: the default view without a batch. Calls still
 * "uploading" are left out: their file never arrived, and they are cleaned up on their own.
 */
const WAITING: CallStatus[] = [
  "queued",
  "transcribing",
  "transcribed",
  "failed",
];
const PREPARING: CallStatus[] = ["queued", "transcribing"];

/**
 * Step 2 for uploaded calls. Coops separates the speakers (agent and customer) and transcribes
 * each call; meanwhile the user can listen to it. Prepared calls go on to the audit.
 */
export default async function PreparePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ batch?: string }>;
}) {
  const { orgSlug } = await params;
  const { batch: rawBatch } = await searchParams;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.upload") && !can(role, "reviews.score")) notFound();
  const batch = z.string().uuid().safeParse(rawBatch).success
    ? rawBatch!
    : null;

  const supabase = await createClient();
  let query = supabase
    .from("calls")
    .select(
      "id, original_filename, status, duration_ms, storage_path, audio_deleted_at, failure_reason, grading_error, agent:agents(display_name)",
    )
    .eq("org_id", org.id)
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
  const q = batch ? `?batch=${batch}` : "";

  return (
    <>
      <AutoRefresh active={preparing.length > 0} seconds={6} />
      <PageHeader
        title="Preparation"
        description="Coops separates the speakers (agent and customer) and transcribes each call so it can be audited. Listen to the recordings while you wait."
      />
      <PageBody className="grid max-w-4xl gap-6">
        <CallFlowSteps current="prepare" orgSlug={org.slug} query={q} />

        {rows.length === 0 ? (
          <EmptyState
            icon={Headphones}
            title="Nothing waiting for preparation"
            description="Upload calls and they appear here while they are prepared."
            action={
              <Button asChild>
                <Link href={`/app/${org.slug}/calls/upload`}>Upload calls</Link>
              </Button>
            }
          />
        ) : (
          <>
            <p className="text-sm" aria-live="polite">
              <strong className="font-medium">
                {ready.length} of {rows.length - audited.length} prepared
              </strong>
              {preparing.length > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  · {preparing.length} still preparing (usually a minute or two)
                </span>
              )}
              {audited.length > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  · {audited.length} already sent to the audit
                </span>
              )}
            </p>

            <ul className="bg-card divide-y rounded-xl border">
              {rows.map((c) => {
                const agent = (
                  c.agent as unknown as { display_name: string } | null
                )?.display_name;
                const canPlay = Boolean(c.storage_path) && !c.audio_deleted_at;
                return (
                  <li key={c.id} className="grid gap-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="grid min-w-0 gap-0.5">
                        <Link
                          href={`/app/${org.slug}/calls/${c.id}`}
                          className="truncate font-medium hover:underline"
                        >
                          {c.original_filename}
                        </Link>
                        <p className="text-muted-foreground text-xs">
                          {agent ?? "Unassigned agent"} ·{" "}
                          {formatDuration(c.duration_ms)}
                        </p>
                      </div>
                      <PrepState
                        status={c.status}
                        reason={c.failure_reason ?? c.grading_error}
                      />
                    </div>
                    {canPlay && (
                      <CallAudio callId={c.id} durationMs={c.duration_ms} />
                    )}
                    {c.status === "failed" && can(role, "calls.upload") && (
                      <div>
                        <RetryCallButton callId={c.id} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
              <p className="text-muted-foreground prose-measure text-sm">
                {ready.length === 0
                  ? "The audit opens once a call is prepared."
                  : preparing.length > 0
                    ? `${ready.length} ready. Calls still preparing can be audited later from here.`
                    : "Every call is prepared. The AI audits each one against your scorecard and documents."}
              </p>
              {can(role, "reviews.score") ? (
                <StartAuditButton
                  orgId={org.id}
                  orgSlug={org.slug}
                  callIds={ready.map((c) => c.id)}
                  batchId={batch}
                />
              ) : (
                <p className="text-muted-foreground text-sm">
                  A QA analyst or admin starts the audit.
                </p>
              )}
            </div>
            {audited.length > 0 && (
              <p className="text-sm">
                <Link
                  href={`/app/${org.slug}/calls/audit${q || `?ids=${audited.map((c) => c.id).join(",")}`}`}
                  className="text-brand-ink underline-offset-2 hover:underline"
                >
                  See the audit for calls already sent
                </Link>
              </p>
            )}
          </>
        )}
      </PageBody>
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
        <CheckCircle2 className="size-3.5" aria-hidden="true" /> Prepared ·
        ready to audit
      </span>
    );
  if (status === "transcribing")
    return (
      <span className={cn(base, "bg-accent text-accent-foreground")}>
        <Loader2
          className="size-3.5 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        Separating speakers and transcribing
      </span>
    );
  if (status === "failed")
    return (
      <span
        className={cn(base, "bg-alert-soft text-alert")}
        title={reason ?? undefined}
      >
        <CircleAlert className="size-3.5" aria-hidden="true" />
        {reason ?? "Couldn't be prepared"}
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
