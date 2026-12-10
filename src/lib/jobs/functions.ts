import "server-only";
import { inngest } from "./client";
import {
  checkTranscription,
  cleanupAbandonedUploads,
  failCall,
  MAX_POLLS,
  pollDelaySeconds,
  purgeExpiredAudio,
  startTranscription,
  type Submission,
} from "@/lib/calls/pipeline";
import {
  AudioFetchError,
  ensureAudio,
  pollConnection,
  purgeNotSampledAudio,
} from "@/lib/calls/ingest";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoAuditsAfterPreparing, gradeCall } from "@/lib/grading/grade";
import { enqueueTranscription } from "./enqueue";
import {
  issueMonthlyInvoices,
  reconcilePendingPayments,
  refreshBillingStatuses,
} from "@/lib/billing/service";

/** Downloads a connected call's audio; permanent problems fail the call instead of retrying. */
async function fetchAudioOrFail(callId: string): Promise<boolean> {
  try {
    return await ensureAudio(callId);
  } catch (err) {
    if (err instanceof AudioFetchError && err.permanent) {
      await failCall(callId, err.message);
      return false;
    }
    throw err;
  }
}

/** call/uploaded → (fetch audio) → submit to the provider → poll until the transcript is stored. */
export const transcribeCall = inngest.createFunction(
  {
    id: "transcribe-call",
    triggers: [{ event: "call/uploaded" }],
    concurrency: [{ key: "event.data.orgId", limit: 10 }],
    retries: 4,
    onFailure: async ({
      event,
      error,
    }: {
      event: { data: { event: { data: { callId?: string } } } };
      error: Error;
    }) => {
      const callId = event.data.event.data.callId;
      if (callId)
        await failCall(
          callId,
          `Transcription failed after several attempts: ${error.message}`,
        );
    },
  },
  async ({ event, step }) => {
    const { callId } = event.data as { callId: string; orgId: string };
    const hasAudio = await step.run("fetch-audio", () =>
      fetchAudioOrFail(callId),
    );
    if (!hasAudio) return { callId, outcome: "no-audio" };
    let submission: Submission | null = await step.run("submit", () =>
      startTranscription(callId),
    );
    if (!submission) return { callId, outcome: "skipped" };

    for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
      await step.sleep(`wait-${attempt}`, `${pollDelaySeconds(attempt)}s`);
      const current: Submission = submission;
      const outcome = await step.run(`check-${attempt}`, () =>
        checkTranscription(callId, current),
      );
      if (outcome.state === "resubmitted") submission = outcome.submission;
      else if (outcome.state !== "pending") {
        // Phone-system calls are audited straight away; uploads wait for "Audit".
        if (
          outcome.state === "done" &&
          (await step.run("auto-audit", () => autoAuditsAfterPreparing(callId)))
        )
          await step.sendEvent("grade", {
            name: "call/transcribed",
            data: { callId, orgId: event.data.orgId as string },
          });
        return { callId, outcome: outcome.state };
      }
    }
    await step.run("timeout", () =>
      failCall(callId, "Transcription took too long. Try again."),
    );
    return { callId, outcome: "timeout" };
  },
);

/** call/fetch-audio: keep a pushed recording that wasn't audited (for 7 days). */
export const fetchCallAudio = inngest.createFunction(
  {
    id: "fetch-call-audio",
    triggers: [{ event: "call/fetch-audio" }],
    concurrency: [{ key: "event.data.orgId", limit: 5 }],
    retries: 3,
  },
  async ({ event, step }) => {
    const { callId } = event.data as { callId: string };
    await step.run("fetch-audio", async () => {
      try {
        await ensureAudio(callId);
      } catch (err) {
        if (!(err instanceof AudioFetchError && err.permanent)) throw err;
      }
    });
    return { callId };
  },
);

/** Every 5 minutes: ask each phone-system connection for new calls. */
export const pollAllConnections = inngest.createFunction(
  {
    id: "poll-all-connections",
    triggers: [{ cron: "*/5 * * * *" }],
  },
  async ({ step }) => {
    const ids = await step.run("list-connections", async () => {
      const { data } = await createAdminClient()
        .from("phone_connections")
        .select("id, org_id")
        .neq("status", "paused");
      return data ?? [];
    });
    if (ids.length) {
      const slot = Math.floor(Date.now() / 300_000);
      await step.sendEvent(
        "fan-out",
        ids.map((c) => ({
          id: `poll-${c.id}-${slot}`,
          name: "connection/poll",
          data: { connectionId: c.id, orgId: c.org_id },
        })),
      );
    }
    return { connections: ids.length };
  },
);

export const pollOneConnection = inngest.createFunction(
  {
    id: "poll-connection",
    triggers: [{ event: "connection/poll" }],
    // One sync per connection at a time; Genesys allows two export jobs per org.
    concurrency: [{ key: "event.data.connectionId", limit: 1 }],
    retries: 2,
  },
  async ({ event, step }) => {
    const { connectionId, orgId } = event.data as {
      connectionId: string;
      orgId: string;
    };
    const result = await step.run("sync", () => pollConnection(connectionId));
    if (result.audited.length)
      await step.run("enqueue", () =>
        enqueueTranscription(
          result.audited.map((id) => ({ id, orgId })),
          "upload",
        ),
      );
    return { found: result.found, audited: result.audited.length };
  },
);

/** Daily: retention purge, not-audited audio past 7 days, abandoned uploads. */
export const dailyHousekeeping = inngest.createFunction(
  {
    id: "daily-housekeeping",
    triggers: [{ cron: "TZ=Africa/Dar_es_Salaam 0 2 * * *" }],
  },
  async ({ step }) => {
    const purged = await step.run("purge-expired-audio", () =>
      purgeExpiredAudio(),
    );
    const notSampled = await step.run("purge-not-audited-audio", () =>
      purgeNotSampledAudio(),
    );
    const abandoned = await step.run("cleanup-abandoned-uploads", () =>
      cleanupAbandonedUploads(),
    );
    return { purged, notSampled, abandoned };
  },
);

/** Grades a transcribed call. Retryable provider errors (rate limits, outages) are retried. */
export const gradeCallJob = inngest.createFunction(
  {
    id: "grade-call",
    triggers: [{ event: "call/transcribed" }],
    concurrency: [{ key: "event.data.orgId", limit: 5 }],
    retries: 3,
  },
  async ({ event, step }) => {
    const { callId } = event.data as { callId: string; orgId: string };
    return await step.run("grade", async () => {
      const outcome = await gradeCall(callId);
      if (outcome.state === "failed" && outcome.retryable)
        throw new Error(outcome.message);
      return outcome;
    });
  },
);

/** 1st of the month, 01:00 East Africa Time: invoice last month's usage. */
export const monthlyInvoices = inngest.createFunction(
  {
    id: "monthly-invoices",
    triggers: [{ cron: "TZ=Africa/Dar_es_Salaam 0 1 1 * *" }],
  },
  async ({ step }) => {
    const issued = await step.run("issue-invoices", () =>
      issueMonthlyInvoices(),
    );
    const statuses = await step.run("refresh-statuses", () =>
      refreshBillingStatuses(),
    );
    return { ...issued, ...statuses };
  },
);

/** Daily: overdue invoices move subscriptions to past due, then suspended. */
export const billingDaily = inngest.createFunction(
  {
    id: "billing-daily",
    triggers: [{ cron: "TZ=Africa/Dar_es_Salaam 0 7 * * *" }],
  },
  async ({ step }) =>
    step.run("refresh-statuses", () => refreshBillingStatuses()),
);

/** Every 10 minutes: settle checkouts whose webhook or return never arrived. */
export const reconcilePayments = inngest.createFunction(
  {
    id: "reconcile-payments",
    triggers: [{ cron: "*/10 * * * *" }],
  },
  async ({ step }) => step.run("reconcile", () => reconcilePendingPayments()),
);

export const functions = [
  transcribeCall,
  gradeCallJob,
  fetchCallAudio,
  pollAllConnections,
  pollOneConnection,
  dailyHousekeeping,
  monthlyInvoices,
  billingDaily,
  reconcilePayments,
];
