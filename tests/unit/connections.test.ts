import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  API_KEY_PATTERN,
  apiKeyFromHeader,
  generateApiKey,
  hashApiKey,
} from "@/lib/security/api-keys";
import { decryptWithKey, encryptWithKey } from "@/lib/security/secrets";
import {
  checkRecordingUrl,
  isPublicAddress,
  UnsafeUrlError,
} from "@/lib/security/safe-download";
import {
  contactIdFromKey,
  dayFolders,
  normalizePrefix,
} from "@/lib/connectors/amazon-connect";
import {
  conversationToCall,
  createGenesysConnector,
} from "@/lib/connectors/genesys-cloud";
import { ConnectorError, matchAgentByIdentity } from "@/lib/connectors/types";
import { createCallSchema, filenameForUrl } from "@/lib/api/calls-schema";

describe("API keys", () => {
  it("generates keys in the documented format and stores only a hash", () => {
    const { key, prefix, hash } = generateApiKey();
    expect(key).toMatch(API_KEY_PATTERN);
    expect(prefix).toBe(key.slice(0, 12));
    expect(hash).toBe(hashApiKey(key));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(generateApiKey().key).not.toBe(key);
  });

  it("reads only well-formed bearer keys", () => {
    const { key } = generateApiKey();
    expect(apiKeyFromHeader(`Bearer ${key}`)).toBe(key);
    expect(apiKeyFromHeader(`bearer ${key}`)).toBe(key);
    expect(apiKeyFromHeader(key)).toBeNull();
    expect(apiKeyFromHeader("Bearer coops_short")).toBeNull();
    expect(apiKeyFromHeader(null)).toBeNull();
  });
});

describe("connection secrets", () => {
  const key = randomBytes(32);
  it("round-trips and is bound to the organization", () => {
    const token = encryptWithKey('{"clientSecret":"s3cret"}', "org-a", key);
    expect(token.startsWith("v1.")).toBe(true);
    expect(token).not.toContain("s3cret");
    expect(decryptWithKey(token, "org-a", key)).toBe(
      '{"clientSecret":"s3cret"}',
    );
    expect(() => decryptWithKey(token, "org-b", key)).toThrow();
    expect(() => decryptWithKey(token, "org-a", randomBytes(32))).toThrow();
  });
  it("never produces the same ciphertext twice", () => {
    expect(encryptWithKey("x", "o", key)).not.toBe(
      encryptWithKey("x", "o", key),
    );
  });
});

describe("recording URL safety", () => {
  it.each([
    ["10.0.0.5", false],
    ["127.0.0.1", false],
    ["169.254.169.254", false],
    ["192.168.1.10", false],
    ["172.16.4.4", false],
    ["100.64.0.1", false],
    ["0.0.0.0", false],
    ["::1", false],
    ["fd00::1", false],
    ["fe80::1", false],
    ["::ffff:10.0.0.1", false],
    ["8.8.8.8", true],
    ["41.212.3.4", true],
    ["2001:4860:4860::8888", true],
  ])("isPublicAddress(%s) = %s", (ip, expected) => {
    expect(isPublicAddress(ip)).toBe(expected);
  });

  it("accepts public https links", () => {
    expect(
      checkRecordingUrl("https://recordings.example.com/a.wav?sig=1").hostname,
    ).toBe("recordings.example.com");
  });

  it.each([
    "http://recordings.example.com/a.wav",
    "https://user:pass@example.com/a.wav",
    "https://example.com:8443/a.wav",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/a.wav",
    "https://localhost/a.wav",
    "https://db.internal/a.wav",
    "file:///etc/passwd",
    "not a url",
  ])("rejects %s", (url) => {
    expect(() => checkRecordingUrl(url)).toThrow(UnsafeUrlError);
  });
});

describe("Amazon Connect helpers", () => {
  it("reads the contact ID from a recording key", () => {
    expect(
      contactIdFromKey(
        "connect/acme/CallRecordings/2026/12/01/1B2C3D4E-1111-2222-3333-444455556666_20261201T14:30_UTC.wav",
      ),
    ).toBe("1b2c3d4e-1111-2222-3333-444455556666");
    expect(
      contactIdFromKey("connect/acme/CallRecordings/2026/12/01/notes.txt"),
    ).toBeNull();
  });

  it("lists the UTC day folders a window covers", () => {
    expect(
      dayFolders(
        new Date("2026-11-30T22:00:00Z"),
        new Date("2026-12-01T01:00:00Z"),
      ),
    ).toEqual(["2026/11/30", "2026/12/01"]);
    expect(
      dayFolders(
        new Date("2026-12-01T05:00:00Z"),
        new Date("2026-12-01T06:00:00Z"),
      ),
    ).toEqual(["2026/12/01"]);
  });

  it("normalises the recordings path", () => {
    expect(normalizePrefix(" /connect/acme/CallRecordings/ ")).toBe(
      "connect/acme/CallRecordings",
    );
  });
});

describe("Genesys Cloud", () => {
  const conversation = {
    conversationId: "c-1",
    conversationStart: "2026-12-01T10:00:00.000Z",
    conversationEnd: "2026-12-01T10:05:12.000Z",
    originatingDirection: "inbound",
    participants: [
      { purpose: "customer", participantName: "+255700000000" },
      { purpose: "acd", participantName: "Cards" },
      { purpose: "agent", userId: "u-9", participantName: "Neema" },
    ],
  };

  it("turns a finished conversation into a call", () => {
    expect(conversationToCall(conversation)).toMatchObject({
      externalRef: "c-1",
      durationMs: 312_000,
      direction: "inbound",
      queue: "Cards",
      agentIdentities: ["u-9", "Neema"],
      sourceRef: { conversationId: "c-1" },
    });
  });

  it("skips conversations still in progress", () => {
    expect(
      conversationToCall({ ...conversation, conversationEnd: undefined }),
    ).toBeNull();
  });

  function fakeFetch(routes: Record<string, (init?: RequestInit) => Response>) {
    return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const route = Object.keys(routes).find((r) => u.endsWith(r));
      if (!route) throw new Error(`unexpected ${u}`);
      return routes[route]!(init);
    }) as unknown as typeof fetch;
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  it("polls new finished voice calls and skips known ones", async () => {
    let query: Record<string, unknown> | undefined;
    const fetchImpl = fakeFetch({
      "/oauth/token": () => json({ access_token: "t", expires_in: 86400 }),
      "/api/v2/analytics/conversations/details/query": (init) => {
        query = JSON.parse(String(init?.body));
        return json({
          conversations: [
            conversation,
            { ...conversation, conversationId: "c-2" },
            {
              ...conversation,
              conversationId: "c-3",
              conversationEnd: undefined,
            },
          ],
        });
      },
    });
    const connector = createGenesysConnector(
      { environment: "mypurecloud.ie" },
      { clientId: "id", clientSecret: "secret" },
      fetchImpl,
    );
    const now = new Date("2026-12-01T12:00:00Z");
    const result = await connector.poll(
      { since: "2026-12-01T11:55:00Z" },
      now,
      async () => new Set(["c-2"]),
    );
    expect(result.calls.map((c) => c.externalRef)).toEqual(["c-1"]);
    expect(result.cursor).toEqual({ since: now.toISOString() });
    // Looks back 2 hours before the cursor so calls in progress at the last sync are found.
    expect(query?.interval).toBe(
      "2026-12-01T09:55:00.000Z/2026-12-01T12:00:00.000Z",
    );
  });

  it("explains bad credentials and treats rate limits as temporary", async () => {
    const bad = createGenesysConnector(
      { environment: "mypurecloud.ie" },
      { clientId: "id", clientSecret: "wrong" },
      fakeFetch({
        "/oauth/token": () => json({ error: "invalid_client" }, 401),
      }),
    );
    await expect(bad.test()).rejects.toMatchObject({ permanent: true });

    const busy = createGenesysConnector(
      { environment: "mypurecloud.ie" },
      { clientId: "id", clientSecret: "secret" },
      fakeFetch({
        "/oauth/token": () => json({ access_token: "t" }),
        "/api/v2/analytics/conversations/details/query": () => json({}, 429),
      }),
    );
    const err = await busy.test().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConnectorError);
    expect((err as ConnectorError).permanent).toBe(false);
  });

  it("refuses unknown regions", () => {
    expect(() =>
      createGenesysConnector(
        { environment: "evil.example.com" },
        { clientId: "a", clientSecret: "b" },
      ),
    ).toThrow(ConnectorError);
  });
});

describe("agent matching", () => {
  const agents = [
    { id: "a1", display_name: "Neema Mushi", external_id: "AG102" },
    { id: "a2", display_name: "John Doe", external_id: "neema@acme.co.tz" },
    { id: "a3", display_name: "Asha", external_id: null },
    { id: "a4", display_name: "Asha", external_id: null },
    {
      id: "a5",
      display_name: "Old Agent",
      external_id: "AG001",
      archived: true,
    },
  ];
  it("matches by agent ID first, case-insensitively", () => {
    expect(matchAgentByIdentity(agents, ["ag102"])).toBe("a1");
    expect(matchAgentByIdentity(agents, ["u-9", "NEEMA@acme.co.tz"])).toBe(
      "a2",
    );
  });
  it("falls back to a unique exact name", () => {
    expect(matchAgentByIdentity(agents, ["u-9", "Neema Mushi"])).toBe("a1");
  });
  it("leaves ambiguous, archived and unknown agents unassigned", () => {
    expect(matchAgentByIdentity(agents, ["Asha"])).toBeNull();
    expect(matchAgentByIdentity(agents, ["AG001"])).toBeNull();
    expect(matchAgentByIdentity(agents, ["nobody"])).toBeNull();
    expect(matchAgentByIdentity(agents, [])).toBeNull();
  });
});

describe("POST /api/v1/calls body", () => {
  it("needs exactly one of recording_url or upload", () => {
    expect(createCallSchema.safeParse({ external_id: "x" }).success).toBe(
      false,
    );
    expect(
      createCallSchema.safeParse({
        recording_url: "https://example.com/a.wav",
        upload: { filename: "a.wav", size: 10 },
      }).success,
    ).toBe(false);
    expect(
      createCallSchema.safeParse({ recording_url: "https://example.com/a.wav" })
        .success,
    ).toBe(true);
    expect(
      createCallSchema.safeParse({ upload: { filename: "a.wav", size: 1000 } })
        .success,
    ).toBe(true);
  });

  it("rejects unknown fields, bad audio types and oversized files", () => {
    expect(
      createCallSchema.safeParse({
        recording_url: "https://e.com/a.wav",
        org_id: "x",
      }).success,
    ).toBe(false);
    expect(
      createCallSchema.safeParse({ upload: { filename: "a.exe", size: 10 } })
        .success,
    ).toBe(false);
    expect(
      createCallSchema.safeParse({
        upload: { filename: "a.wav", size: 300 * 1024 * 1024 },
      }).success,
    ).toBe(false);
    expect(
      createCallSchema.safeParse({
        recording_url: "https://e.com/a.wav",
        started_at: "yesterday",
      }).success,
    ).toBe(false);
  });

  it("names a linked recording after its file when it can", () => {
    expect(filenameForUrl("https://e.com/rec/0042.mp3?sig=abc", "x.wav")).toBe(
      "0042.mp3",
    );
    expect(filenameForUrl("https://e.com/download?id=42", "CALL-42.wav")).toBe(
      "CALL-42.wav",
    );
  });
});
