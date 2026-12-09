import "server-only";
import { serverEnv } from "@/lib/env";
import { createAnthropicProvider } from "./anthropic";
import { LLMError, type LLMProvider } from "./types";

export * from "./types";

/** The configured grading model. Throws a non-retryable LLMError when no key is set. */
export function getLLMProvider(): LLMProvider {
  const env = serverEnv();
  if (!env.ANTHROPIC_API_KEY)
    throw new LLMError(
      "AI grading is not set up: ANTHROPIC_API_KEY is missing.",
      false,
    );
  return createAnthropicProvider({
    apiKey: env.ANTHROPIC_API_KEY,
    model: env.ANTHROPIC_MODEL,
  });
}

export function llmConfigured(): boolean {
  return Boolean(serverEnv().ANTHROPIC_API_KEY);
}
