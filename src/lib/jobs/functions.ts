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

/** call/uploaded → submit to the provider → poll until the transcript is stored. */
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
      else if (outcome.state !== "pending")
        return { callId, outcome: outcome.state };
    }
    await step.run("timeout", () =>
      failCall(callId, "Transcription took too long. Try again."),
    );
    return { callId, outcome: "timeout" };
  },
);

/** Daily: delete audio past each org's retention period and abandoned uploads. */
export const dailyHousekeeping = inngest.createFunction(
  {
    id: "daily-housekeeping",
    triggers: [{ cron: "TZ=Africa/Dar_es_Salaam 0 2 * * *" }],
  },
  async ({ step }) => {
    const purged = await step.run("purge-expired-audio", () =>
      purgeExpiredAudio(),
    );
    const abandoned = await step.run("cleanup-abandoned-uploads", () =>
      cleanupAbandonedUploads(),
    );
    return { purged, abandoned };
  },
);

export const functions = [transcribeCall, dailyHousekeeping];
