import "server-only";
import { serverEnv } from "@/lib/env";
import { createAssemblyAiProvider } from "./assemblyai";
import {
  TranscriptionNotConfiguredError,
  type TranscriptionProvider,
} from "./types";

export * from "./types";

/** The configured speech-to-text provider. Throws TranscriptionNotConfiguredError without a key. */
export function getTranscriptionProvider(): TranscriptionProvider {
  const env = serverEnv();
  if (!env.ASSEMBLYAI_API_KEY) throw new TranscriptionNotConfiguredError();
  return createAssemblyAiProvider({
    apiKey: env.ASSEMBLYAI_API_KEY,
    region: env.ASSEMBLYAI_REGION,
  });
}

export function transcriptionConfigured(): boolean {
  return Boolean(serverEnv().ASSEMBLYAI_API_KEY);
}
