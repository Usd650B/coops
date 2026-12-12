import { describe, expect, it } from "vitest";
import {
  areaBreakdown,
  bucketDays,
  commonFailures,
  figureChanges,
  localDayRange,
  readFigures,
  recurringProblems,
  teamFigures,
  toCriterionStats,
  trendPoints,
} from "@/lib/analytics/overview";
import type { CriterionStats } from "@/lib/performance/profile";

const criterion = (
  key: string,
  area: CriterionStats["area"],
  applicable: number,
  met: number,
  partial = 0,
): CriterionStats => ({
  key,
  label: key.replace(/_/g, " "),
  section: null,
  area,
  applicable,
  met,
  partial,
  notMet: applicable - met - partial,
  points: met * 2 + partial,
  maxPoints: applicable * 2,
});

describe("localDayRange", () => {
  it("covers today and the days before it, as the calls list reads from and to", () => {
    // 15:00 in Nairobi (UTC+3) on 12 December.
    const r = localDayRange({ to: "2026-12-12T12:00:00.000Z", days: 30 }, 3);
    expect(r).toEqual({
      fromDay: "2026-11-13",
      toDay: "2026-12-12",
      from: "2026-11-12T21:00:00.000Z",
      to: "2026-12-12T21:00:00.000Z",
      prevFrom: "2026-10-13T21:00:00.000Z",
    });
  });

  it("moves to the next local day after local midnight", () => {
    // 01:00 on 13 December in Nairobi, still 12 December in UTC.
    const r = localDayRange({ to: "2026-12-12T22:00:00.000Z", days: 7 }, 3);
    expect([r.fromDay, r.toDay]).toEqual(["2026-12-07", "2026-12-13"]);
  });
});

describe("bucketDays", () => {
  const range = { fromDay: "2026-11-13", toDay: "2026-12-12" };

  it("opens a day, a week or a month, kept inside the period", () => {
    expect(bucketDays("2026-12-01", "day", range)).toEqual({
      from: "2026-12-01",
      to: "2026-12-01",
    });
    expect(bucketDays("2026-11-30", "week", range)).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
    });
    // The week the period starts in, and the one it ends in.
    expect(bucketDays("2026-11-09", "week", range)).toEqual({
      from: "2026-11-13",
      to: "2026-11-15",
    });
    expect(bucketDays("2026-12-07", "week", range).to).toBe("2026-12-12");
    expect(bucketDays("2026-11-01", "month", range)).toEqual({
      from: "2026-11-13",
      to: "2026-11-30",
    });
  });
});

describe("trendPoints", () => {
  it("fills every bucket, leaving gaps where nothing was audited", () => {
    const { qa, compliance } = trendPoints(
      [
        {
          bucket: "2026-12-01T00:00:00+00:00",
          calls: 2,
          score_sum: "170",
          checked_calls: 2,
          breached_calls: 1,
        },
        {
          bucket: "2026-12-03",
          calls: 1,
          score_sum: 90,
          checked_calls: 0,
          breached_calls: 0,
        },
      ],
      ["2026-12-01", "2026-12-02", "2026-12-03"],
    );
    expect(qa).toEqual([
      { date: "2026-12-01", calls: 2, value: 85 },
      { date: "2026-12-02", calls: 0, value: null },
      { date: "2026-12-03", calls: 1, value: 90 },
    ]);
    expect(compliance.map((p) => p.value)).toEqual([50, null, null]);
    expect(trendPoints(null, ["2026-12-01"]).qa[0]?.value).toBeNull();
  });
});

describe("readFigures", () => {
  it("has nothing to average without calls", () => {
    const f = readFigures(undefined);
    expect(f).toMatchObject({
      received: 0,
      audited: 0,
      avgQa: null,
      passRate: null,
      critical: 0,
    });
  });

  it("follows the Compliance page's pass rate and the calls table's column", () => {
    const f = readFigures({
      received: "12",
      audited: 10,
      scored: 10,
      score_sum: 812,
      critical: 1,
      checked: 8,
      breached: 2,
      compliance_review: 1,
      compliance_passed: 5,
      compliance_unchecked: 2,
      resolved: 6,
      partly_resolved: 2,
      unresolved: 1,
      resolution_unclear: 1,
    });
    expect(f.avgQa).toBeCloseTo(81.2);
    // 6 of the 8 calls with a rule checked had no failure that stands.
    expect(f.passRate).toBe(75);
    expect(f.mix).toEqual({ breach: 2, review: 1, passed: 5, unchecked: 2 });
    expect(f.resolution).toEqual({
      resolved: 6,
      partial: 2,
      unresolved: 1,
      unclear: 1,
    });
  });
});

describe("figureChanges", () => {
  const figures = (audited: number, scoreSum: number, checked: number) =>
    readFigures({
      received: audited,
      audited,
      scored: audited,
      score_sum: scoreSum,
      critical: 1,
      checked,
      breached: 1,
      compliance_review: 0,
      compliance_passed: 0,
      compliance_unchecked: 0,
      resolved: 0,
      partly_resolved: 0,
      unresolved: 0,
      resolution_unclear: 0,
    });

  it("compares with the previous period", () => {
    expect(figureChanges(figures(10, 850, 4), figures(8, 640, 5))).toEqual({
      audited: 2,
      avgQa: 5,
      passRate: -5,
      critical: 0,
    });
  });

  it("shows no change against a period without audited calls", () => {
    expect(figureChanges(figures(10, 850, 4), readFigures(null))).toEqual({
      audited: null,
      avgQa: null,
      passRate: null,
      critical: null,
    });
  });
});

describe("criteria", () => {
  const stats = [
    criterion("greet", "greeting", 10, 10),
    criterion("verify_identity", "compliance", 10, 6, 1),
    criterion("listen", "communication", 10, 8),
    criterion("recap", "closing", 4, 1, 1),
    criterion("hold_etiquette", "communication", 3, 1),
    criterion("untagged", null, 5, 0),
  ];

  it("names rows from criterion_results and keeps only known areas", () => {
    const rows = toCriterionStats(
      [
        {
          criterion_key: "greet",
          area: "greeting",
          applicable: "4",
          met: 3,
          partial: 1,
          not_met: 0,
          points: 7,
          max_points: 8,
        },
        {
          criterion_key: "odd",
          area: "weather",
          applicable: 1,
          met: 1,
          partial: 0,
          not_met: 0,
          points: 1,
          max_points: 1,
        },
      ],
      (key) => ({ label: key.toUpperCase(), section: "Opening" }),
    );
    expect(rows[0]).toMatchObject({
      key: "greet",
      label: "GREET",
      section: "Opening",
      area: "greeting",
      applicable: 4,
    });
    expect(rows[1]?.area).toBeNull();
  });

  it("lists the criteria missed on the most calls", () => {
    expect(
      commonFailures(stats, 3).map((f) => [f.key, f.misses, f.share]),
    ).toEqual([
      ["untagged", 5, 100],
      ["verify_identity", 4, 40],
      ["recap", 3, 75],
    ]);
    // Equal misses: the larger share first. Criteria always met aren't failures.
    expect(commonFailures(stats).map((f) => f.key)).toEqual([
      "untagged",
      "verify_identity",
      "recap",
      "hold_etiquette",
      "listen",
    ]);
  });

  it("breaks the score down by area, weakest criteria first", () => {
    const areas = areaBreakdown(stats);
    expect(areas.map((a) => a.area)).toEqual([
      "greeting",
      "communication",
      "compliance",
      "closing",
    ]);
    const communication = areas.find((a) => a.area === "communication")!;
    expect(communication.criteria.map((c) => c.key)).toEqual([
      "hold_etiquette",
      "listen",
    ]);
    expect(communication.pct).toBeCloseTo((100 * 18) / 26);
  });
});

describe("recurringProblems", () => {
  const figures = readFigures({
    received: 20,
    audited: 20,
    scored: 20,
    score_sum: 1600,
    critical: 0,
    checked: 20,
    breached: 4,
    compliance_review: 0,
    compliance_passed: 16,
    compliance_unchecked: 0,
    resolved: 14,
    partly_resolved: 2,
    unresolved: 1,
    resolution_unclear: 3,
  });

  it("keeps rules failed on two or more calls and unresolved issues, most calls first", () => {
    const problems = recurringProblems({
      rules: [
        {
          rule_key: "kyc",
          rule_title: "Verify identity",
          severity: "critical",
          checked: 20,
          failed: 2,
        },
        {
          rule_key: "disclosure",
          rule_title: "Read the disclosure",
          severity: "high",
          checked: 10,
          failed: "4",
        },
        {
          rule_key: "once",
          rule_title: "Failed once",
          severity: "low",
          checked: 20,
          failed: 1,
        },
      ],
      figures,
    });
    expect(
      problems.map((p) => [p.kind === "rule" ? p.key : p.kind, p.count, p.of]),
    ).toEqual([
      ["disclosure", 4, 10],
      // Three of the 17 calls whose resolution could be judged.
      ["unresolved", 3, 17],
      ["kyc", 2, 20],
    ]);
    expect(recurringProblems({ rules: [], figures }, 1)).toHaveLength(1);
  });

  it("finds nothing recurring in a quiet period", () => {
    expect(
      recurringProblems({ rules: [], figures: readFigures(null) }),
    ).toEqual([]);
  });
});

describe("teamFigures", () => {
  it("averages each team and lists agents without a team last", () => {
    const teams = teamFigures([
      {
        team_id: null,
        agents: 1,
        calls: 4,
        score_sum: 380,
        checked_calls: 0,
        breached_calls: 0,
        critical_calls: 0,
      },
      {
        team_id: "a",
        agents: 3,
        calls: 10,
        score_sum: 800,
        checked_calls: 10,
        breached_calls: 1,
        critical_calls: 2,
      },
      {
        team_id: "b",
        agents: 2,
        calls: 5,
        score_sum: 450,
        checked_calls: 4,
        breached_calls: 0,
        critical_calls: 0,
      },
      {
        team_id: "quiet",
        agents: 2,
        calls: 0,
        score_sum: 0,
        checked_calls: 0,
        breached_calls: 0,
        critical_calls: 0,
      },
    ]);
    expect(teams.map((t) => [t.id, t.avgQa, t.compliance, t.critical])).toEqual(
      [
        ["b", 90, 100, 0],
        ["a", 80, 90, 2],
        [null, 95, null, 0],
      ],
    );
  });
});
