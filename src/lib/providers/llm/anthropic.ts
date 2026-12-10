import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { gradeOutputSchema } from "@/lib/grading/prompt";
import {
  LLMError,
  type GradeRequest,
  type GradeResponse,
  type LLMProvider,
} from "./types";

/** Models that accept server-side refusal fallbacks (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
]);

export function createAnthropicProvider(opts: {
  apiKey: string;
  model: string;
}): LLMProvider {
  const client = new Anthropic({
    apiKey: opts.apiKey,
    maxRetries: 3,
    timeout: 5 * 60 * 1000,
  });
  const fallbacks = FALLBACK_MODELS.has(opts.model);

  return {
    name: "anthropic",
    async grade(req: GradeRequest): Promise<GradeResponse> {
      let res;
      try {
        res = await client.beta.messages.parse({
          model: opts.model,
          max_tokens: 16000,
          // The rubric is identical for every call on a scorecard version: cache it.
          system: [
            { type: "text", text: req.system, cache_control: { type: "ephemeral" } },
          ],
          messages: [{ role: "user", content: req.user }],
          // Reading the scorecard and every reference document carefully before each verdict.
          thinking: { type: "adaptive" },
          output_config: {
            effort: "high",
            format: betaZodOutputFormat(gradeOutputSchema),
          },
          betas: fallbacks ? ["server-side-fallback-2026-07-01"] : undefined,
          fallbacks: fallbacks ? "default" : undefined,
        });
      } catch (err) {
        throw toLLMError(err);
      }

      if (res.stop_reason === "refusal")
        throw new LLMError(
          "The AI declined to grade this call. Review it manually.",
          false,
        );
      if (res.stop_reason === "max_tokens")
        throw new LLMError("The AI's answer was cut off. Try grading again.", true);
      const output = res.parsed_output;
      if (!output)
        throw new LLMError("The AI returned an answer Coops could not read.", true);
      return {
        output,
        model: res.model,
        inputTokens:
          res.usage.input_tokens +
          (res.usage.cache_read_input_tokens ?? 0) +
          (res.usage.cache_creation_input_tokens ?? 0),
        outputTokens: res.usage.output_tokens,
      };
    },
  };
}

function toLLMError(err: unknown): LLMError {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return new LLMError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.", false);
  if (err instanceof Anthropic.BadRequestError)
    return new LLMError(`The grading request was rejected: ${err.message}`.slice(0, 400), false);
  if (err instanceof Anthropic.RateLimitError)
    return new LLMError("The AI provider is rate-limiting requests. Coops will retry.", true);
  if (err instanceof Anthropic.APIConnectionError)
    return new LLMError("Could not reach the AI provider. Coops will retry.", true);
  if (err instanceof Anthropic.APIError)
    return new LLMError(`The AI provider failed (${err.status ?? "no status"}). Coops will retry.`, true);
  return new LLMError(String(err).slice(0, 300), true);
}
