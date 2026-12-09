import "server-only";
import { safeDownload } from "@/lib/security/safe-download";
import { GENESYS_ENVIRONMENTS } from "./options";
import {
  ConnectorError,
  FIRST_SYNC_LOOKBACK_MS,
  MAX_CALLS_PER_POLL,
  MAX_PLATFORM_AGENTS,
  OVERLAP_MS,
  type Connector,
  type DiscoveredCall,
  type FetchedAudio,
  type PlatformAgent,
} from "./types";

/**
 * Genesys Cloud: an OAuth client (client credentials grant) lists finished voice
 * conversations with the analytics details query, then downloads each audited call's
 * recording through a recording batch-download job. Field names follow the official
 * Platform API client (purecloud-platform-client-v2).
 */

const DOMAINS = new Set<string>(GENESYS_ENVIRONMENTS.map((e) => e.domain));

export type GenesysConfig = { environment: string };
export type GenesysSecret = { clientId: string; clientSecret: string };

type Participant = {
  purpose?: string;
  userId?: string;
  participantName?: string;
};
export type GenesysConversation = {
  conversationId?: string;
  conversationStart?: string;
  conversationEnd?: string;
  originatingDirection?: string;
  participants?: Participant[];
};

/** Turns an analytics conversation into a call Coops can ingest (null = not finished yet). */
export function conversationToCall(
  c: GenesysConversation,
): DiscoveredCall | null {
  if (!c.conversationId || !c.conversationEnd) return null;
  const agent = c.participants?.find((p) => p.purpose === "agent" && p.userId);
  const queue = c.participants?.find(
    (p) => p.purpose === "acd",
  )?.participantName;
  const start = c.conversationStart ? Date.parse(c.conversationStart) : NaN;
  const end = Date.parse(c.conversationEnd);
  const dir = (c.originatingDirection ?? "").toLowerCase();
  return {
    externalRef: c.conversationId,
    filename: `genesys-${c.conversationId}.wav`,
    occurredAt: c.conversationStart ?? null,
    durationMs:
      Number.isFinite(start) && Number.isFinite(end)
        ? Math.max(0, end - start)
        : null,
    direction: dir === "inbound" || dir === "outbound" ? dir : null,
    queue: queue?.slice(0, 120) ?? null,
    agentIdentities: agent
      ? [agent.userId!, agent.participantName ?? ""].filter(Boolean)
      : [],
    sourceRef: { conversationId: c.conversationId },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createGenesysConnector(
  config: GenesysConfig,
  secret: GenesysSecret,
  fetchImpl: typeof fetch = fetch,
): Connector {
  if (!DOMAINS.has(config.environment))
    throw new ConnectorError("Unknown Genesys Cloud region.");
  const api = `https://api.${config.environment}`;
  let token: { value: string; expires: number } | null = null;

  async function accessToken(): Promise<string> {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const res = await fetchImpl(
      `https://login.${config.environment}/oauth/token`,
      {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${secret.clientId}:${secret.clientSecret}`).toString("base64")}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      },
    );
    if (res.status === 400 || res.status === 401)
      throw new ConnectorError(
        "Genesys Cloud rejected the client ID or secret (or they belong to another region).",
      );
    if (!res.ok)
      throw new ConnectorError(
        `Genesys Cloud sign-in failed (HTTP ${res.status}).`,
        res.status < 500,
      );
    const body = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!body.access_token)
      throw new ConnectorError("Genesys Cloud sign-in returned no token.");
    token = {
      value: body.access_token,
      expires: Date.now() + (body.expires_in ?? 3600) * 1000,
    };
    return token.value;
  }

  async function call<T>(
    path: string,
    init: RequestInit = {},
    what = "calling the API",
  ): Promise<T> {
    const res = await fetchImpl(`${api}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 401 || res.status === 403)
      throw new ConnectorError(
        `Genesys Cloud denied access while ${what}. Check the OAuth client's role permissions.`,
      );
    if (res.status === 429 || res.status >= 500)
      throw new ConnectorError(
        `Genesys Cloud is busy (HTTP ${res.status}); will retry.`,
        false,
      );
    if (!res.ok) {
      const text = (await res.text()).slice(0, 200);
      throw new ConnectorError(
        `Genesys Cloud error while ${what} (HTTP ${res.status}): ${text}`,
      );
    }
    return (await res.json()) as T;
  }

  async function queryConversations(
    from: Date,
    to: Date,
    pageSize: number,
    pageNumber: number,
  ) {
    return call<{ conversations?: GenesysConversation[]; totalHits?: number }>(
      "/api/v2/analytics/conversations/details/query",
      {
        method: "POST",
        body: JSON.stringify({
          interval: `${from.toISOString()}/${to.toISOString()}`,
          order: "asc",
          orderBy: "conversationStart",
          paging: { pageSize, pageNumber },
          segmentFilters: [
            {
              type: "and",
              predicates: [
                {
                  type: "dimension",
                  dimension: "mediaType",
                  operator: "matches",
                  value: "voice",
                },
              ],
            },
          ],
        }),
      },
      "listing conversations (analytics:conversationDetail:view)",
    );
  }

  return {
    async test() {
      await accessToken();
      const now = new Date();
      await queryConversations(new Date(now.getTime() - 3_600_000), now, 1, 1);
      return {
        notes: [
          "Recordings are downloaded only for audited calls. The OAuth client also needs recording:recording:view and recording:recordingSegment:view.",
        ],
      };
    },

    async poll(cursor, now, known) {
      const since = cursor.since
        ? new Date(cursor.since)
        : new Date(now.getTime() - FIRST_SYNC_LOOKBACK_MS);
      // Conversations are found by start time; look back so calls that were still in
      // progress at the last sync are picked up once they end.
      const from = new Date(since.getTime() - OVERLAP_MS);
      const finished: DiscoveredCall[] = [];
      for (let page = 1; page <= 20; page++) {
        const res = await queryConversations(from, now, 100, page);
        const convs = res.conversations ?? [];
        for (const c of convs) {
          const call = conversationToCall(c);
          if (call) finished.push(call);
        }
        if (convs.length < 100) break;
      }
      const have = await known(finished.map((c) => c.externalRef));
      const calls = finished
        .filter((c) => !have.has(c.externalRef))
        .slice(0, MAX_CALLS_PER_POLL);
      return { calls, cursor: { since: now.toISOString() } };
    },

    async listAgents() {
      const out: PlatformAgent[] = [];
      for (let page = 1; page <= MAX_PLATFORM_AGENTS / 100; page++) {
        const res = await call<{
          entities?: {
            id?: string;
            name?: string;
            email?: string;
            username?: string;
          }[];
          pageCount?: number;
        }>(
          `/api/v2/users?pageSize=100&pageNumber=${page}&state=active`,
          {},
          "listing users",
        );
        for (const u of res.entities ?? []) {
          if (!u.id) continue;
          out.push({
            platformUserId: u.id,
            name: u.name?.trim() || u.username || u.id,
            username: u.username ?? null,
            email: u.email ?? null,
          });
        }
        if (!res.pageCount || page >= res.pageCount) break;
      }
      return out;
    },

    async fetchAudio(ref): Promise<FetchedAudio> {
      const conversationId = ref.conversationId;
      if (!conversationId)
        throw new ConnectorError("This call has no conversation reference.");
      const metas = await call<{ id?: string; media?: string }[]>(
        `/api/v2/conversations/${encodeURIComponent(conversationId)}/recordingmetadata`,
        {},
        "reading recording metadata (recording:recording:view)",
      );
      const recording = metas.find(
        (m) => m.id && (m.media ?? "audio") === "audio",
      );
      if (!recording?.id)
        throw new ConnectorError(
          "Genesys Cloud has no audio recording for this conversation.",
        );

      const job = await call<{ id?: string }>(
        "/api/v2/recording/batchrequests",
        {
          method: "POST",
          body: JSON.stringify({
            batchDownloadRequestList: [
              { conversationId, recordingId: recording.id },
            ],
          }),
        },
        "requesting the recording download",
      );
      if (!job.id)
        throw new ConnectorError(
          "Genesys Cloud didn't start the download job.",
          false,
        );

      for (let i = 0; i < 40; i++) {
        await sleep(i < 5 ? 2000 : 4000);
        const status = await call<{
          expectedResultCount?: number;
          resultCount?: number;
          results?: {
            resultUrl?: string;
            contentType?: string;
            errorMsg?: string;
          }[];
        }>(
          `/api/v2/recording/batchrequests/${encodeURIComponent(job.id)}`,
          {},
          "checking the download job",
        );
        if ((status.resultCount ?? 0) < (status.expectedResultCount ?? 1))
          continue;
        const result =
          status.results?.find((r) => r.resultUrl) ?? status.results?.[0];
        if (!result?.resultUrl)
          throw new ConnectorError(
            `Genesys Cloud couldn't export the recording${result?.errorMsg ? `: ${result.errorMsg}` : "."}`,
          );
        const file = await safeDownload(result.resultUrl, {
          maxBytes: 200 * 1024 * 1024,
        });
        return {
          bytes: file.bytes,
          contentType: result.contentType ?? file.contentType,
        };
      }
      throw new ConnectorError(
        "The Genesys Cloud recording export is taking too long; will retry.",
        false,
      );
    },
  };
}
