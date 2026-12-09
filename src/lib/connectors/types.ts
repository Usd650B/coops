/** Shared shapes for phone-system connectors (Amazon Connect, Genesys Cloud). */

import type { PlatformAgent } from "@/lib/agents/import";
export type { PlatformAgent };

export type ConnectorKind = "amazon_connect" | "genesys_cloud";

/** A finished call the platform has a recording for. */
export type DiscoveredCall = {
  externalRef: string; // contact id / conversation id
  filename: string;
  occurredAt: string | null;
  durationMs: number | null;
  direction: "inbound" | "outbound" | null;
  queue: string | null;
  /** Platform user id, username, email or name of the agent, to match against Coops agents. */
  agentIdentities: string[];
  /** Where to fetch the audio later (kept server-side). */
  sourceRef: Record<string, string>;
};

export type PollResult = {
  calls: DiscoveredCall[];
  cursor: Record<string, string>;
};

export type FetchedAudio = { bytes: Buffer; contentType: string | null };

export interface Connector {
  /** Checks the credentials and permissions; throws ConnectorError with a readable message. */
  test(): Promise<{ notes: string[] }>;
  /** Finds finished calls since the cursor. `known` filters out refs Coops already has. */
  poll(
    cursor: Record<string, string>,
    now: Date,
    known: (refs: string[]) => Promise<Set<string>>,
  ): Promise<PollResult>;
  fetchAudio(ref: Record<string, string>): Promise<FetchedAudio>;
  /** Lists the platform's users (agents), for bulk import. */
  listAgents(): Promise<PlatformAgent[]>;
}

/** Most users read from a phone system in one import. */
export const MAX_PLATFORM_AGENTS = 5000;

/** An error whose message can be shown to the customer as-is. `permanent` = retrying won't help. */
export class ConnectorError extends Error {
  constructor(
    message: string,
    readonly permanent = true,
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}

/** How far back a new connection looks on its first sync. */
export const FIRST_SYNC_LOOKBACK_MS = 60 * 60 * 1000;
/** Re-scan this much before the cursor, so late-arriving recordings aren't missed. */
export const OVERLAP_MS = 2 * 60 * 60 * 1000;
/** Upper bound of calls taken from one poll; the rest are picked up next time. */
export const MAX_CALLS_PER_POLL = 500;

type AgentLike = {
  id: string;
  display_name: string;
  external_id: string | null;
  platform_user_id?: string | null;
  archived?: boolean;
};

/**
 * Matches a platform agent to a Coops agent: first by the phone-system user id the agent
 * was imported with, then by agent ID (case-insensitive) against
 * any identity the platform gave (user id, username, email), then by exact display name.
 * Returns null when nothing or more than one agent matches.
 */
export function matchAgentByIdentity(
  agents: AgentLike[],
  identities: string[],
): string | null {
  const ids = identities.map((i) => i.trim().toLowerCase()).filter(Boolean);
  if (!ids.length) return null;
  const active = agents.filter((a) => !a.archived);
  const byPlatform = active.filter(
    (a) => a.platform_user_id && ids.includes(a.platform_user_id.toLowerCase()),
  );
  if (byPlatform.length === 1) return byPlatform[0]!.id;
  const byId = active.filter(
    (a) => a.external_id && ids.includes(a.external_id.toLowerCase()),
  );
  if (byId.length === 1) return byId[0]!.id;
  if (byId.length > 1) return null;
  const byName = active.filter((a) =>
    ids.includes(a.display_name.trim().toLowerCase()),
  );
  return byName.length === 1 ? byName[0]!.id : null;
}
