/**
 * Provider-neutral transcription types. Adapters translate their provider's request and
 * response shapes to these, so the pipeline and the UI never see provider JSON.
 */

export type SpeakerRole = "agent" | "customer" | "unknown";

/** One turn of speech. Times are milliseconds from the start of the recording. */
export type Segment = {
  /** Provider speaker label ("A", "B") or channel label ("ch1", "ch2"). */
  speaker: string;
  role: SpeakerRole;
  start_ms: number;
  end_ms: number;
  text: string;
  confidence: number | null;
};

export type TranscriptionRequest = {
  /** A URL the provider can fetch the audio from (short-lived signed URL). */
  audioUrl: string;
  /** Agent and caller on separate channels (stereo recording). */
  multichannel: boolean;
  /** Org vocabulary: product names, local terms. */
  keyterms: string[];
  redactPii: boolean;
};

export type TranscriptionResult = {
  text: string;
  segments: Segment[];
  languageCode: string | null;
  durationMs: number | null;
  model: string | null;
  redacted: boolean;
  warnings: string[];
  raw: unknown;
};

export type JobStatus =
  | { state: "pending" }
  | { state: "failed"; error: string }
  | { state: "completed"; result: TranscriptionResult };

export interface TranscriptionProvider {
  readonly id: string;
  /** Submits a job and returns the provider's job id. Throws on transport or validation errors. */
  submit(
    request: TranscriptionRequest,
  ): Promise<{ jobId: string; warnings: string[] }>;
  /** Reads the job. Never throws for a provider-side job failure; returns state "failed". */
  check(jobId: string): Promise<JobStatus>;
}

export class TranscriptionNotConfiguredError extends Error {
  constructor(
    message = "Transcription is not configured: set ASSEMBLYAI_API_KEY.",
  ) {
    super(message);
    this.name = "TranscriptionNotConfiguredError";
  }
}
