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
import { AudioFetchError, ensureAudio } from "@/lib/calls/ingest";
import { failCall } from "@/lib/calls/pipeline";
import { autoAuditsAfterPreparing, gradeCall } from "@/lib/grading/grade";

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
  if (inngestEnabled()) {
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

/** Grade (or re-grade) transcribed calls against the default scorecard. */
export async function enqueueGrading(calls: { id: string; orgId: string }[]) {
  if (calls.length === 0) return;
  if (inngestEnabled()) {
    const stamp = Date.now();
    await inngest.send(
      calls.map((c) => ({
        id: `grade-${c.id}-${stamp}`,
        name: "call/transcribed",
        data: { callId: c.id, orgId: c.orgId },
      })),
    );
    return;
  }
  after(async () => {
    for (const c of calls)
      await gradeCall(c.id).catch((err) =>
        logger.error("jobs.inline_grade_failed", {
          call_id: c.id,
          err: String(err),
        }),
      );
  });
}

function inngestEnabled() {
  const env = serverEnv();
  return (
    Boolean(env.INNGEST_EVENT_KEY) ||
    process.env.INNGEST_DEV === "1" ||
    // A demo deployment (COOPS_DEMO=1) has no Inngest keys: run in-process instead.
    (env.NODE_ENV === "production" && process.env.COOPS_DEMO !== "1")
  );
}

/** Keep the audio of pushed calls that weren't audited, so a reviewer can pull them in. */
export async function enqueueAudioFetch(
  calls: { id: string; orgId: string }[],
) {
  if (calls.length === 0) return;
  if (inngestEnabled()) {
    await inngest.send(
      calls.map((c) => ({
        id: `fetch-${c.id}`,
        name: "call/fetch-audio",
        data: { callId: c.id, orgId: c.orgId },
      })),
    );
    return;
  }
  after(async () => {
    for (const c of calls) await ensureAudio(c.id).catch(() => undefined);
  });
}

const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

async function runInline(callId: string) {
  try {
    try {
      if (!(await ensureAudio(callId))) return;
    } catch (err) {
      await failCall(
        callId,
        err instanceof AudioFetchError ? err.message : String(err),
      );
      return;
    }
    let submission: Submission | null = await startTranscription(callId);
    for (let attempt = 0; submission && attempt < MAX_POLLS; attempt++) {
      await sleep(pollDelaySeconds(attempt));
      const outcome = await checkTranscription(callId, submission);
      if (outcome.state === "resubmitted") submission = outcome.submission;
      else if (outcome.state !== "pending") {
        // Phone-system calls are audited straight away; uploads wait for "Audit".
        if (
          outcome.state === "done" &&
          (await autoAuditsAfterPreparing(callId))
        )
          await gradeCall(callId);
        return;
      }
    }
  } catch (err) {
    logger.error("jobs.inline_failed", { call_id: callId, err: String(err) });
  }
}
