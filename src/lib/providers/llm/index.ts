import "server-only";
import { serverEnv } from "@/lib/env";
import { createOpenAIProvider } from "./openai";
import { LLMError, type LLMProvider } from "./types";

export * from "./types";

/** The configured grading model. Throws a non-retryable LLMError when no key is set. */
export function getLLMProvider(): LLMProvider {
  const env = serverEnv();
  if (!env.OPENAI_API_KEY)
    throw new LLMError(
      "AI grading is not set up: OPENAI_API_KEY is missing.",
      false,
    );
  return createOpenAIProvider({
    apiKey: env.OPENAI_API_KEY,
    model: env.AI_REASONING_MODEL,
    temperature: env.AI_TEMPERATURE,
    maxRetries: env.AI_MAX_RETRIES,
    timeoutMs: env.AI_TIMEOUT,
  });
}

export function llmConfigured(): boolean {
  return Boolean(serverEnv().OPENAI_API_KEY);
}
