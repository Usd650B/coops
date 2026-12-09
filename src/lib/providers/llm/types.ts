import type { GradeOutput } from "@/lib/grading/prompt";

/** Provider-neutral grading call. Adapters return validated output or throw LLMError. */
export type GradeRequest = {
  /** Instructions and rubric; stable per scorecard version (cacheable). */
  system: string;
  /** The transcript. */
  user: string;
};

export type GradeResponse = {
  output: GradeOutput;
  /** The model that actually produced the answer (may differ from the requested one on fallback). */
  model: string;
  inputTokens: number;
  outputTokens: number;
};

export class LLMError extends Error {
  constructor(
    message: string,
    /** True when trying again later may succeed (rate limits, outages, timeouts). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "LLMError";
  }
}

export interface LLMProvider {
  readonly name: string;
  grade(request: GradeRequest): Promise<GradeResponse>;
}
