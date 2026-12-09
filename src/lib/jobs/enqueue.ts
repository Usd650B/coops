import "server-only";
import { after } from "next/server";
import { inngest } from "./client";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  checkTranscription,
  MAX_POLLS,
  pollDelaySeconds,
  startTranscription,
  type Submission,
} from "@/lib/calls/pipeline";

/**
 * Queue transcription for calls whose audio is stored. Uses Inngest when it is configured
 * (always in production). In local development without Inngest, runs the same pipeline
 * functions in-process after the response, so uploads can be tried end to end.
 */
export async function enqueueTranscription(
  calls: { id: string; orgId: string }[],
  reason: "upload" | "retry",
) {
  if (calls.length === 0) return;
  const env = serverEnv();
  const useInngest =
    Boolean(env.INNGEST_EVENT_KEY) ||
    process.env.INNGEST_DEV === "1" ||
    env.NODE_ENV === "production";

  if (useInngest) {
    const stamp = reason === "retry" ? `-${Date.now()}` : "";
    await inngest.send(
      calls.map((c) => ({
        id: `${reason}-${c.id}${stamp}`,
        name: "call/uploaded",
        data: { callId: c.id, orgId: c.orgId },
      })),
    );
    return;
  }

  logger.info("jobs.inline_runner", { count: calls.length });
  after(async () => {
    await Promise.all(calls.map((c) => runInline(c.id)));
  });
}

const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

async function runInline(callId: string) {
  try {
    let submission: Submission | null = await startTranscription(callId);
    for (let attempt = 0; submission && attempt < MAX_POLLS; attempt++) {
      await sleep(pollDelaySeconds(attempt));
      const outcome = await checkTranscription(callId, submission);
      if (outcome.state === "resubmitted") submission = outcome.submission;
      else if (outcome.state !== "pending") return;
    }
  } catch (err) {
    logger.error("jobs.inline_failed", { call_id: callId, err: String(err) });
  }
}
