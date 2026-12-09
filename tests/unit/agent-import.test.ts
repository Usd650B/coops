import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectClient, SearchUsersCommand } from "@aws-sdk/client-connect";
import {
  cellsToStrings,
  guessColumns,
  parseDelimited,
  planAgentImport,
  rowsFromPlatform,
  rowsFromSheet,
  TEMPLATE_CSV,
  type ExistingAgent,
  type ImportRow,
} from "@/lib/agents/import";
import { matchAgentByIdentity } from "@/lib/connectors/types";
import { createAmazonConnectConnector } from "@/lib/connectors/amazon-connect";
import { createGenesysConnector } from "@/lib/connectors/genesys-cloud";

const agent = (
  over: Partial<ExistingAgent> & { id: string },
): ExistingAgent => ({
  display_name: "Agent",
  external_id: null,
  filename_pattern: null,
  platform_user_id: null,
  user_id: null,
  archived: false,
  ...over,
});
const row = (
  over: Partial<ImportRow> & { line: number; name: string },
): ImportRow => ({
  externalId: null,
  filenamePattern: null,
  email: null,
  platformUserId: null,
  ...over,
});
const sheetOpts = { source: "spreadsheet" as const, overwriteIds: true };

describe("reading spreadsheets", () => {
  it("parses CSV with quotes, escaped quotes, CRLF, BOM and blank lines", () => {
    const text =
      '﻿Name,Agent ID\r\n"Mushi, Neema",AG102\r\n\r\n"Said ""Bwana"" Ali",AG103\r\n';
    expect(parseDelimited(text)).toEqual([
      ["Name", "Agent ID"],
      ["Mushi, Neema", "AG102"],
      ['Said "Bwana" Ali', "AG103"],
    ]);
  });

  it("detects semicolon and tab delimiters (Excel in many locales)", () => {
    expect(parseDelimited("Name;ID\nNeema;AG1")).toEqual([
      ["Name", "ID"],
      ["Neema", "AG1"],
    ]);
    expect(parseDelimited("Name\tID\nNeema\tAG1")).toEqual([
      ["Name", "ID"],
      ["Neema", "AG1"],
    ]);
  });

  it("guesses columns from common headers, including Swahili and split names", () => {
    expect(
      guessColumns(["Agent Name", "Employee ID", "E-mail", "Team"]),
    ).toEqual({
      name: 0,
      externalId: 1,
      email: 2,
    });
    expect(guessColumns(["First name", "Last name", "Extension"])).toEqual({
      firstName: 0,
      lastName: 1,
      externalId: 2,
    });
    expect(guessColumns(["Jina", "Barua pepe"])).toEqual({ name: 0, email: 1 });
    expect(guessColumns(["Agent's name (as in HR)", "x"]).name).toBe(0);
  });

  it("builds rows, joining first and last names and skipping empty lines", () => {
    const sheet = [
      ["First name", "Last name", "Ext"],
      ["Neema", "Mushi", "102"],
      ["", "", ""],
      ["Baraka", "", ""],
    ];
    const rows = rowsFromSheet(sheet, guessColumns(sheet[0]!));
    expect(rows.map((r) => [r.line, r.name, r.externalId])).toEqual([
      [2, "Neema Mushi", "102"],
      [4, "Baraka", null],
    ]);
  });

  it("turns Excel cell values into strings", () => {
    expect(
      cellsToStrings([
        ["Name", "ID"],
        ["Neema ", 102],
        [null, null],
        ["Asha", new Date("2026-01-02T00:00:00Z")],
      ]),
    ).toEqual([
      ["Name", "ID"],
      ["Neema", "102"],
      ["Asha", "2026-01-02"],
    ]);
  });

  it("the downloadable template imports cleanly", () => {
    const sheet = parseDelimited(TEMPLATE_CSV);
    const plan = planAgentImport(
      [],
      rowsFromSheet(sheet, guessColumns(sheet[0]!)),
      sheetOpts,
    );
    expect(plan.counts).toEqual({ add: 3, update: 0, same: 0, error: 0 });
  });
});

describe("planning an import", () => {
  const existing = [
    agent({ id: "a1", display_name: "Neema Mushi", external_id: "AG102" }),
    agent({ id: "a2", display_name: "Baraka Otieno" }),
    agent({
      id: "a3",
      display_name: "Asha",
      external_id: "AG200",
      platform_user_id: "u-asha",
    }),
  ];

  it("adds new agents and updates existing ones matched by ID or name", () => {
    const plan = planAgentImport(
      existing,
      [
        row({ line: 2, name: "Neema M. Mushi", externalId: "ag102" }),
        row({ line: 3, name: "Baraka Otieno", externalId: "AG103" }),
        row({ line: 4, name: "Zawadi Kimaro", externalId: "AG104" }),
      ],
      sheetOpts,
    );
    expect(plan.results.map((r) => r.status)).toEqual([
      "update",
      "update",
      "add",
    ]);
    expect(plan.updates).toEqual([
      { line: 2, id: "a1", patch: { display_name: "Neema M. Mushi" } },
      { line: 3, id: "a2", patch: { external_id: "AG103" } },
    ]);
    expect(plan.adds[0]!.agent).toMatchObject({
      display_name: "Zawadi Kimaro",
      external_id: "AG104",
      source: "spreadsheet",
    });
  });

  it("reports unchanged rows and never touches agents missing from the file", () => {
    const plan = planAgentImport(
      existing,
      [row({ line: 2, name: "Neema Mushi", externalId: "AG102" })],
      sheetOpts,
    );
    expect(plan.counts).toEqual({ add: 0, update: 0, same: 1, error: 0 });
    expect(plan.updates).toEqual([]);
  });

  it("skips invalid rows and duplicates inside the file with a reason", () => {
    const plan = planAgentImport(
      existing,
      [
        row({ line: 2, name: "", externalId: "X1" }),
        row({ line: 3, name: "Bad Id", externalId: "AG 1/2" }),
        row({ line: 4, name: "Juma", externalId: "AG300" }),
        row({ line: 5, name: "Juma Again", externalId: "ag300" }),
        row({ line: 6, name: "Rehema" }),
        row({ line: 7, name: "rehema" }),
        row({ line: 8, name: "Ali", email: "not-an-email" }),
      ],
      sheetOpts,
    );
    expect(plan.results.map((r) => [r.line, r.status])).toEqual([
      [2, "error"],
      [3, "error"],
      [4, "add"],
      [5, "error"],
      [6, "add"],
      [7, "error"],
      [8, "error"],
    ]);
    expect(plan.results[3]!.note).toBe("Same agent as line 4");
    expect(plan.adds).toHaveLength(2);
  });

  it("doesn't steal an ID another agent already uses", () => {
    const plan = planAgentImport(
      existing,
      [row({ line: 2, name: "Baraka Otieno", externalId: "AG200" })],
      sheetOpts,
    );
    // AG200 belongs to Asha, who is linked to a phone-system user: matched by ID, so it's Asha's row.
    expect(plan.results[0]).toMatchObject({ status: "update", agentId: "a3" });
    const plan2 = planAgentImport(
      [
        agent({ id: "x", display_name: "Baraka Otieno" }),
        agent({ id: "y", display_name: "Other", external_id: "AG9" }),
      ],
      [row({ line: 2, name: "Baraka Otieno", externalId: "AG9" })],
      sheetOpts,
    );
    expect(plan2.results[0]).toMatchObject({ status: "update", agentId: "y" });
  });

  it("links Coops logins by email, once per person", () => {
    const members = [{ id: "user-1", email: "Neema@Bank.co.tz" }];
    const plan = planAgentImport(
      existing,
      [
        row({
          line: 2,
          name: "Neema Mushi",
          externalId: "AG102",
          email: "neema@bank.co.tz",
        }),
      ],
      { ...sheetOpts, members },
    );
    expect(plan.updates[0]!.patch).toEqual({ user_id: "user-1" });
    const already = planAgentImport(
      [
        ...existing,
        agent({ id: "a9", display_name: "Linked", user_id: "user-1" }),
      ],
      [
        row({
          line: 2,
          name: "Neema Mushi",
          externalId: "AG102",
          email: "neema@bank.co.tz",
        }),
      ],
      { ...sheetOpts, members },
    );
    expect(already.counts.same).toBe(1);
  });
});

describe("importing from a phone system", () => {
  const users = [
    {
      platformUserId: "u-asha",
      name: "Asha Juma",
      username: "asha.j",
      email: null,
    },
    {
      platformUserId: "u-neema",
      name: "Neema Mushi",
      username: "neema@bank.co.tz",
      email: "neema@bank.co.tz",
    },
    { platformUserId: "u-new", name: "", username: "has spaces", email: null },
  ];

  it("uses the username as agent ID when it fits, else no ID", () => {
    expect(
      rowsFromPlatform(users).map((r) => [
        r.name,
        r.externalId,
        r.platformUserId,
      ]),
    ).toEqual([
      ["Asha Juma", "asha.j", "u-asha"],
      ["Neema Mushi", "neema@bank.co.tz", "u-neema"],
      ["has spaces", null, "u-new"],
    ]);
  });

  it("re-imports update the same agent and keep IDs set by hand", () => {
    const existing = [
      agent({
        id: "a3",
        display_name: "Asha",
        external_id: "AG200",
        platform_user_id: "u-asha",
      }),
      agent({ id: "a1", display_name: "Neema Mushi", external_id: "AG102" }),
    ];
    const plan = planAgentImport(existing, rowsFromPlatform(users), {
      source: "genesys_cloud",
      overwriteIds: false,
    });
    expect(plan.results.map((r) => [r.name, r.status])).toEqual([
      ["Asha Juma", "update"],
      ["Neema Mushi", "update"],
      ["has spaces", "add"],
    ]);
    // Asha: renamed, AG200 kept. Neema: matched by name, linked to the platform user, AG102 kept.
    expect(plan.updates).toEqual([
      { line: 1, id: "a3", patch: { display_name: "Asha Juma" } },
      { line: 2, id: "a1", patch: { platform_user_id: "u-neema" } },
    ]);
    expect(plan.adds[0]!.agent).toMatchObject({
      platform_user_id: "u-new",
      source: "genesys_cloud",
    });
  });

  it("calls match the imported agent by phone-system user id first", () => {
    const agents = [
      {
        id: "a",
        display_name: "Asha",
        external_id: "AG200",
        platform_user_id: "U-ASHA",
        archived: false,
      },
      {
        id: "b",
        display_name: "u-asha",
        external_id: null,
        platform_user_id: null,
        archived: false,
      },
    ];
    expect(matchAgentByIdentity(agents, ["u-asha", "Asha Juma"])).toBe("a");
  });
});

describe("listing phone-system users", () => {
  afterEach(() => vi.restoreAllMocks());

  it("Amazon Connect: pages through SearchUsers and builds names", async () => {
    const send = vi
      .spyOn(ConnectClient.prototype, "send")
      .mockImplementation((async (cmd: unknown) => {
        expect(cmd).toBeInstanceOf(SearchUsersCommand);
        const token = (cmd as SearchUsersCommand).input.NextToken;
        return token
          ? { Users: [{ Id: "u2", Username: "baraka", IdentityInfo: {} }] }
          : {
              Users: [
                {
                  Id: "u1",
                  Username: "neema",
                  IdentityInfo: { FirstName: "Neema", LastName: "Mushi" },
                },
                { Username: "no-id" },
              ],
              NextToken: "p2",
            };
      }) as never);
    const c = createAmazonConnectConnector(
      { region: "eu-west-2", instanceId: "inst", bucket: "b", prefix: "p" },
      { accessKeyId: "k", secretAccessKey: "s" },
    );
    expect(await c.listAgents()).toEqual([
      {
        platformUserId: "u1",
        name: "Neema Mushi",
        username: "neema",
        email: null,
      },
      { platformUserId: "u2", name: "baraka", username: "baraka", email: null },
    ]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("Amazon Connect: explains a missing connect:SearchUsers permission", async () => {
    vi.spyOn(ConnectClient.prototype, "send").mockRejectedValue(
      Object.assign(new Error("denied"), {
        name: "AccessDeniedException",
      }) as never,
    );
    const c = createAmazonConnectConnector(
      { region: "eu-west-2", instanceId: "inst", bucket: "b", prefix: "p" },
      { accessKeyId: "k", secretAccessKey: "s" },
    );
    await expect(c.listAgents()).rejects.toThrow(/connect:SearchUsers/);
  });

  it("Genesys Cloud: pages through active users", async () => {
    const pages: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/oauth/token"))
        return new Response(
          JSON.stringify({ access_token: "t", expires_in: 3600 }),
        );
      pages.push(new URL(u).searchParams.get("pageNumber")!);
      const page = Number(new URL(u).searchParams.get("pageNumber"));
      return new Response(
        JSON.stringify({
          pageCount: 2,
          entities:
            page === 1
              ? [
                  {
                    id: "g1",
                    name: "Neema Mushi",
                    email: "neema@bank.co.tz",
                    username: "neema@bank.co.tz",
                  },
                ]
              : [{ id: "g2", name: " ", username: "baraka@bank.co.tz" }],
        }),
      );
    }) as unknown as typeof fetch;
    const c = createGenesysConnector(
      { environment: "mypurecloud.ie" },
      { clientId: "i", clientSecret: "s" },
      fetchImpl,
    );
    expect(await c.listAgents()).toEqual([
      {
        platformUserId: "g1",
        name: "Neema Mushi",
        username: "neema@bank.co.tz",
        email: "neema@bank.co.tz",
      },
      {
        platformUserId: "g2",
        name: "baraka@bank.co.tz",
        username: "baraka@bank.co.tz",
        email: null,
      },
    ]);
    expect(pages).toEqual(["1", "2"]);
  });
});
