import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { gradeOutputSchema } from "@/lib/grading/prompt";
import {
  LLMError,
  type GradeRequest,
  type GradeResponse,
  type LLMProvider,
} from "./types";

/** Older chat models (gpt-4o, gpt-4.1, gpt-3.5): no reasoning setting, temperature allowed. */
const CHAT_MODEL = /^(chatgpt-4o|gpt-4o|gpt-4\.1|gpt-4-|gpt-4$|gpt-3\.5)/;

export function isReasoningModel(model: string): boolean {
  return !CHAT_MODEL.test(model);
}

/**
 * Model-specific request settings. Reasoning models take an effort level and reject
 * temperature; older chat models take temperature and cap their answer at 16,384 tokens.
 */
export function modelSettings(
  model: string,
  want: {
    effort: "low" | "medium" | "high";
    temperature: number;
    maxOutputTokens: number;
  },
) {
  return isReasoningModel(model)
    ? {
        reasoning: { effort: want.effort },
        max_output_tokens: want.maxOutputTokens,
      }
    : {
        temperature: want.temperature,
        max_output_tokens: Math.min(want.maxOutputTokens, 16_000),
      };
}

export type OpenAIOptions = {
  apiKey: string;
  model: string;
  temperature: number;
  maxRetries: number;
  timeoutMs: number;
};

/** Grades calls with an OpenAI model through the Responses API and a strict JSON schema. */
export function createOpenAIProvider(opts: OpenAIOptions): LLMProvider {
  const client = new OpenAI({
    apiKey: opts.apiKey,
    maxRetries: opts.maxRetries,
    timeout: opts.timeoutMs,
  });

  return {
    name: "openai",
    async grade(req: GradeRequest): Promise<GradeResponse> {
      let res;
      try {
        res = await client.responses.parse({
          model: opts.model,
          // The rubric is the same for every call on a scorecard version, so it goes first:
          // OpenAI caches a repeated prompt prefix automatically.
          instructions: req.system,
          input: [{ role: "user", content: req.user }],
          // Reading the scorecard and every reference document carefully before each verdict.
          ...modelSettings(opts.model, {
            effort: "high",
            temperature: opts.temperature,
            maxOutputTokens: 32_000,
          }),
          text: { format: zodTextFormat(gradeOutputSchema, "call_grade") },
          store: false,
        });
      } catch (err) {
        throw toLLMError(err);
      }

      if (refused(res))
        throw new LLMError(
          "The AI declined to grade this call. Review it manually.",
          false,
        );
      if (res.incomplete_details?.reason === "max_output_tokens")
        throw new LLMError(
          "The AI's answer was cut off. Try grading again.",
          true,
        );
      const output = res.output_parsed;
      if (!output)
        throw new LLMError(
          "The AI returned an answer Coops could not read.",
          true,
        );
      return {
        output,
        model: res.model,
        inputTokens: res.usage?.input_tokens ?? 0,
        outputTokens: res.usage?.output_tokens ?? 0,
      };
    },
  };
}

/** True when the model refused instead of answering in the schema. */
export function refused(res: {
  output: ReadonlyArray<{ type: string; content?: unknown }>;
}): boolean {
  return res.output.some(
    (item) =>
      item.type === "message" &&
      Array.isArray(item.content) &&
      item.content.some((part: { type?: string }) => part?.type === "refusal"),
  );
}

export function toLLMError(err: unknown): LLMError {
  if (
    err instanceof OpenAI.AuthenticationError ||
    err instanceof OpenAI.PermissionDeniedError
  )
    return new LLMError(
      "The OpenAI API key was rejected. Check OPENAI_API_KEY.",
      false,
    );
  if (err instanceof OpenAI.BadRequestError)
    return new LLMError(
      `The grading request was rejected: ${err.message}`.slice(0, 400),
      false,
    );
  if (err instanceof OpenAI.RateLimitError)
    return new LLMError(
      "The AI provider is rate-limiting requests. Coops will retry.",
      true,
    );
  if (err instanceof OpenAI.APIConnectionError)
    return new LLMError(
      "Could not reach the AI provider. Coops will retry.",
      true,
    );
  if (err instanceof OpenAI.APIError)
    return new LLMError(
      `The AI provider failed (${err.status ?? "no status"}). Coops will retry.`,
      true,
    );
  return new LLMError(String(err).slice(0, 300), true);
}
