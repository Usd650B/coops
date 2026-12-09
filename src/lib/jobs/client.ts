import "server-only";
import { Inngest } from "inngest";

/**
 * Inngest client. In development without keys it talks to the local Inngest Dev Server
 * (`npx inngest-cli dev`) when INNGEST_DEV=1; see `enqueue.ts` for the no-Inngest fallback.
 */
export const inngest = new Inngest({ id: "coops" });

export type CallUploadedEvent = {
  name: "call/uploaded";
  data: { callId: string; orgId: string };
};
