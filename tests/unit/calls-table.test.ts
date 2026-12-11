import { describe, expect, it } from "vitest";

import {
  callListQuery,
  dayBounds,
  hasFilters,
  parseCallListParams,
  savedViewQuery,
  sortChange,
  validDay,
} from "@/lib/calls/list-params";
import { csvCell, toCsv } from "@/lib/csv";

const AGENT = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";

describe("All calls URL parameters", () => {
  it("falls back to the audited list, newest first, page 1", () => {
    const p = parseCallListParams({});
    expect(p).toMatchObject({
      list: "audited",
      q: "",
      from: null,
      to: null,
      agent: null,
      status: null,
      sort: "date",
      dir: "desc",
      page: 1,
    });
    expect(callListQuery(p)).toBe("");
    expect(hasFilters(p)).toBe(false);
  });

  it("reads the older ?status=waiting links as the second tab", () => {
    const p = parseCallListParams({ status: "waiting" });
    expect(p.list).toBe("waiting");
    expect(p.status).toBeNull();
    expect(callListQuery(p)).toBe("list=waiting");
  });

  it("ignores values that don't belong to the list or aren't valid", () => {
    const p = parseCallListParams({
      list: "audited",
      status: "error", // a waiting-list status
      compliance: "breach",
      language: "xx",
      agent: "not-a-uuid",
      department: AGENT.toUpperCase(),
      sort: "price",
      dir: "sideways",
      page: "-3",
      q: `  ${"a".repeat(150)}  `,
    });
    expect(p.status).toBeNull();
    expect(p.compliance).toBe("breach");
    expect(p.language).toBeNull();
    expect(p.agent).toBeNull();
    expect(p.department).toBe(AGENT);
    expect(p.sort).toBe("date");
    expect(p.dir).toBe("desc");
    expect(p.page).toBe(1);
    expect(p.q).toHaveLength(100);
  });

  it("has no score sorting or compliance filter for calls waiting for audit", () => {
    const p = parseCallListParams({
      list: "waiting",
      sort: "score",
      compliance: "breach",
      status: "ready",
    });
    expect(p.sort).toBe("date");
    expect(p.compliance).toBeNull();
    expect(p.status).toBe("ready");
  });

  it("puts a reversed date range the right way round", () => {
    const p = parseCallListParams({ from: "2026-12-10", to: "2026-12-01" });
    expect([p.from, p.to]).toEqual(["2026-12-01", "2026-12-10"]);
  });

  it("accepts only real calendar days", () => {
    expect(validDay("2026-02-28")).toBe("2026-02-28");
    expect(validDay("2028-02-29")).toBe("2028-02-29");
    expect(validDay("2026-02-29")).toBeNull();
    expect(validDay("2026-13-01")).toBeNull();
    expect(validDay("0002-12-11")).toBeNull(); // a year still being typed
    expect(validDay("11/12/2026")).toBeNull();
  });

  it("leaves defaults out of links and drops list filters when the tab changes", () => {
    const p = parseCallListParams({
      q: "neema",
      status: "failed",
      compliance: "breach",
      language: "sw",
      sort: "score",
      page: "3",
    });
    expect(callListQuery(p)).toBe(
      "q=neema&status=failed&language=sw&compliance=breach&sort=score&page=3",
    );
    expect(callListQuery(p, { list: "waiting" })).toBe(
      "list=waiting&q=neema&language=sw",
    );
  });

  it("reads the dashboard's drill-downs on audited calls only", () => {
    const p = parseCallListParams({
      team: AGENT,
      missed: "verify_identity",
      rule: "kyc_check",
      resolution: "not_resolved",
    });
    expect(p).toMatchObject({
      team: AGENT,
      missed: "verify_identity",
      rule: "kyc_check",
      resolution: "not_resolved",
    });
    expect(hasFilters(p)).toBe(true);
    expect(callListQuery(p)).toBe(
      `team=${AGENT}&missed=verify_identity&rule=kyc_check&resolution=not_resolved`,
    );
    // Switching to calls waiting for their audit keeps the team, drops the results filters.
    expect(callListQuery(p, { list: "waiting" })).toBe(
      `list=waiting&team=${AGENT}`,
    );
    const waiting = parseCallListParams({
      list: "waiting",
      missed: "verify_identity",
      resolution: "resolved",
    });
    expect([waiting.missed, waiting.resolution]).toEqual([null, null]);
  });

  it("refuses drill-down values that aren't keys or known outcomes", () => {
    const p = parseCallListParams({
      team: "north",
      missed: "Verify identity",
      rule: "x".repeat(65),
      resolution: "solved",
    });
    expect([p.team, p.missed, p.rule, p.resolution]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(hasFilters(p)).toBe(false);
  });

  it("flips the direction on the same column and starts fresh on another", () => {
    const p = parseCallListParams({ sort: "duration", page: "2" });
    expect(p.dir).toBe("desc");
    expect(callListQuery(p, sortChange(p, "duration"))).toBe(
      "sort=duration&dir=asc",
    );
    // Scores start lowest first, so failures come to the top.
    expect(callListQuery(p, sortChange(p, "score"))).toBe("sort=score");
    expect(callListQuery(p, sortChange(p, "date"))).toBe("");
  });

  it("saves views without the page, and only with values the table understands", () => {
    expect(savedViewQuery("?list=waiting&status=error&page=4")).toBe(
      "list=waiting&status=error",
    );
    expect(savedViewQuery("q=x&sort=drop%20table&evil=1&agent=" + AGENT)).toBe(
      `q=x&agent=${AGENT}`,
    );
    expect(savedViewQuery("")).toBe("");
  });

  it("turns local days into UTC bounds for the organization's time zone", () => {
    // East Africa Time is UTC+3: 11 December starts at 21:00 UTC on the 10th.
    expect(dayBounds("2026-12-11", "2026-12-11", 3)).toEqual({
      from: "2026-12-10T21:00:00.000Z",
      to: "2026-12-11T21:00:00.000Z",
    });
    expect(dayBounds(null, "2026-12-31", 2)).toEqual({
      from: null,
      to: "2026-12-31T22:00:00.000Z",
    });
  });
});

describe("CSV export", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('Call "A", part 2')).toBe('"Call ""A"", part 2"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvCell("plain")).toBe("plain");
  });

  it("stops spreadsheet formulas in text but keeps numbers as numbers", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+254700000000")).toBe("'+254700000000");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell(-4.5)).toBe("-4.5");
    expect(csvCell(Number.NaN)).toBe("");
  });

  it("writes empty cells for missing values and Yes/No for booleans", () => {
    expect(toCsv([["a", null, undefined, true, false, 82.5]])).toBe(
      "a,,,Yes,No,82.5",
    );
    expect(
      toCsv([
        ["h1", "h2"],
        ["x", "y"],
      ]),
    ).toBe("h1,h2\r\nx,y");
  });
});
