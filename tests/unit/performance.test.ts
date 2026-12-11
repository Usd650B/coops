import { describe, expect, it } from "vitest";
import {
  DEFAULT_RANKING,
  DEFAULT_WEIGHTS,
  EMPTY_TOTALS,
  addTotals,
  coachingStateOf,
  isDefaultRanking,
  metricsOf,
  performanceScore,
  rankAgents,
  rankMap,
  rankingSettingsSchema,
  readRankingSettings,
  trendOf,
  type AgentTotals,
} from "@/lib/performance/ranking";
import {
  areaScores,
  distinctTips,
  repeatedGaps,
  strongPoints,
  type CriterionStats,
} from "@/lib/performance/profile";
import { assembleBoard, type AgentInfo } from "@/lib/performance/board";

const totals = (t: Partial<AgentTotals>): AgentTotals => ({
  ...EMPTY_TOTALS,
  ...t,
});
/** An agent measured on the QA score alone, so their performance score equals it. */
const qaOnly = (calls: number, avg: number) =>
  metricsOf(totals({ calls, scoreSum: calls * avg, passed: calls }));

describe("ranking settings", () => {
  it("uses the defaults when nothing usable is saved", () => {
    expect(readRankingSettings({})).toEqual(DEFAULT_RANKING);
    expect(readRankingSettings(null)).toEqual(DEFAULT_RANKING);
    expect(
      readRankingSettings({
        weights: { ...DEFAULT_WEIGHTS, qa: 40 },
        minCalls: 5,
      }),
    ).toEqual(DEFAULT_RANKING);
    expect(isDefaultRanking(DEFAULT_RANKING)).toBe(true);
  });

  it("keeps a saved methodology that follows the rules", () => {
    const saved = {
      weights: {
        qa: 40,
        compliance: 30,
        resolution: 10,
        communication: 10,
        customer: 10,
      },
      minCalls: 12,
    };
    expect(readRankingSettings(saved)).toEqual(saved);
    expect(isDefaultRanking(saved)).toBe(false);
  });

  it("explains why weights are refused", () => {
    const issues = (weights: typeof DEFAULT_WEIGHTS) => {
      const r = rankingSettingsSchema.safeParse({ weights, minCalls: 5 });
      return r.success ? [] : r.error.issues.map((i) => i.message);
    };
    expect(issues({ ...DEFAULT_WEIGHTS, customer: 10 })).toEqual([
      "The weights add up to 105%. They need to add up to 100%.",
    ]);
    expect(
      issues({
        qa: 20,
        compliance: 40,
        resolution: 20,
        communication: 15,
        customer: 5,
      }),
    ).toEqual(["The average QA score needs a weight of at least 30%."]);
    expect(
      issues({
        qa: 50,
        compliance: 10,
        resolution: 10,
        communication: 5,
        customer: 25,
      })[0],
    ).toMatch(/at most 20%/);
    expect(issues({ ...DEFAULT_WEIGHTS, qa: 49.5, customer: 5.5 })).not.toEqual(
      [],
    );
  });

  it("needs at least one call to rank", () => {
    expect(
      rankingSettingsSchema.safeParse({ weights: DEFAULT_WEIGHTS, minCalls: 0 })
        .success,
    ).toBe(false);
  });
});

describe("metricsOf", () => {
  it("turns sums into percentages", () => {
    const m = metricsOf(
      totals({
        calls: 10,
        scoreSum: 800,
        passed: 7,
        checked: 8,
        breached: 2,
        resolutionPoints: 30,
        resolutionMax: 40,
        communicationPoints: 45,
        communicationMax: 50,
        sentimentPoints: 6,
        sentimentCalls: 10,
      }),
    );
    expect(m.qa).toBe(80);
    expect(m.compliance).toBe(75);
    expect(m.resolution).toBe(75);
    expect(m.communication).toBe(90);
    expect(m.customer).toBe(60);
    expect(m.passRate).toBe(70);
  });

  it("leaves out what nothing measured", () => {
    const m = metricsOf(totals({ calls: 3, scoreSum: 210 }));
    expect(m.qa).toBe(70);
    expect(m.compliance).toBeNull();
    expect(m.resolution).toBeNull();
    expect(m.communication).toBeNull();
    expect(m.customer).toBeNull();
    expect(metricsOf(EMPTY_TOTALS).qa).toBeNull();
  });

  it("adds sums, for teams and departments", () => {
    const a = totals({ calls: 2, scoreSum: 150, checked: 1 });
    const b = totals({ calls: 3, scoreSum: 240, breached: 1, checked: 2 });
    expect(addTotals(a, b)).toEqual(
      totals({ calls: 5, scoreSum: 390, checked: 3, breached: 1 }),
    );
  });
});

describe("performanceScore", () => {
  const full = metricsOf(
    totals({
      calls: 10,
      scoreSum: 800,
      checked: 8,
      resolutionPoints: 32,
      resolutionMax: 40,
      communicationPoints: 45,
      communicationMax: 50,
      sentimentPoints: 6,
      sentimentCalls: 10,
    }),
  );

  it("weighs each part by the organization's weights", () => {
    const s = performanceScore(full, DEFAULT_WEIGHTS);
    // 80 × 50% + 100 × 20% + 80 × 15% + 90 × 10% + 60 × 5%
    expect(s.score).toBe(84);
    expect(s.missing).toEqual([]);
    expect(s.parts.map((p) => p.component)).toEqual([
      "qa",
      "compliance",
      "resolution",
      "communication",
      "customer",
    ]);
    expect(s.parts.reduce((a, p) => a + p.share, 0)).toBeCloseTo(100);
  });

  it("spreads the weight of parts nothing measured over the rest", () => {
    const m = { ...full, compliance: null, resolution: null };
    const s = performanceScore(m, DEFAULT_WEIGHTS);
    // (80 × 50 + 90 × 10 + 60 × 5) / 65
    expect(s.score).toBe(80);
    expect(s.missing).toEqual(["compliance", "resolution"]);
    expect(s.parts.find((p) => p.component === "qa")!.share).toBeCloseTo(
      76.92,
      1,
    );
  });

  it("ignores parts the organization doesn't weigh", () => {
    const s = performanceScore(
      { ...full, customer: null },
      { qa: 60, compliance: 40, resolution: 0, communication: 0, customer: 0 },
    );
    expect(s.score).toBe(88);
    expect(s.missing).toEqual([]);
  });

  it("has no score without a QA score", () => {
    expect(
      performanceScore(metricsOf(EMPTY_TOTALS), DEFAULT_WEIGHTS).score,
    ).toBeNull();
  });
});

describe("rankAgents", () => {
  const rows = [
    { id: "d", name: "Dan", metrics: qaOnly(8, 80) },
    { id: "b", name: "Bea", metrics: qaOnly(6, 85) },
    { id: "e", name: "Eve", metrics: qaOnly(3, 99) },
    { id: "a", name: "Ann", metrics: qaOnly(7, 90) },
    { id: "c", name: "Cy", metrics: qaOnly(9, 85) },
    { id: "f", name: "Fay", metrics: qaOnly(4, 60) },
  ];

  it("ranks agents with enough calls; equal scores share a rank", () => {
    const ranked = rankAgents(rows, DEFAULT_RANKING);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ["a", 1],
      ["c", 2], // ties with Bea; more calls, so listed first
      ["b", 2],
      ["d", 4],
      ["f", null], // too few calls, listed by calls
      ["e", null],
    ]);
    expect(ranked.find((r) => r.id === "e")!.eligible).toBe(false);
  });

  it("follows the minimum number of calls", () => {
    const ranked = rankAgents(rows, { ...DEFAULT_RANKING, minCalls: 3 });
    expect(ranked[0]!.id).toBe("e");
    expect(ranked.every((r) => r.rank != null)).toBe(true);
    expect(rankMap(ranked).get("e")).toBe(1);
  });

  it("gives no rank to an agent with no score", () => {
    const ranked = rankAgents(
      [{ id: "x", name: "X", metrics: metricsOf(EMPTY_TOTALS) }],
      { ...DEFAULT_RANKING, minCalls: 0 },
    );
    expect(ranked[0]!.rank).toBeNull();
    expect(rankMap(ranked).size).toBe(0);
  });
});

describe("trendOf", () => {
  it("compares the average QA score with the previous period", () => {
    expect(trendOf(qaOnly(6, 84), qaOnly(5, 80), 5)).toEqual({
      trend: "improving",
      change: 4,
    });
    expect(trendOf(qaOnly(6, 77), qaOnly(5, 80), 5).trend).toBe("declining");
    expect(trendOf(qaOnly(6, 82.9), qaOnly(5, 80), 5).trend).toBe("stable");
  });

  it("needs enough calls in both periods", () => {
    expect(trendOf(qaOnly(6, 90), qaOnly(2, 70), 5)).toEqual({
      trend: "unknown",
      change: null,
    });
    expect(trendOf(qaOnly(6, 90), undefined, 5).trend).toBe("unknown");
  });
});

describe("coachingStateOf", () => {
  const base = {
    groupQa: null,
    change: null,
    minCalls: 5,
    coachingOpen: false,
  };

  it("flags a critical failure on any number of calls", () => {
    const metrics = metricsOf(totals({ calls: 1, scoreSum: 0, critical: 1 }));
    expect(coachingStateOf({ ...base, metrics })).toEqual({
      state: "needs_coaching",
      reasons: ["1 critical failure"],
    });
  });

  it("gives every reason that applies", () => {
    const metrics = metricsOf(
      totals({ calls: 10, scoreSum: 700, passed: 4, checked: 10, breached: 2 }),
    );
    expect(
      coachingStateOf({ ...base, metrics, groupQa: 85, change: -6 }).reasons,
    ).toEqual([
      "Failed 6 of 10 calls",
      "15 points below the team",
      "Down 6 points",
      "Compliance at 80%",
    ]);
  });

  it("shows open coaching first", () => {
    const metrics = metricsOf(totals({ calls: 1, critical: 1 }));
    expect(
      coachingStateOf({ ...base, metrics, coachingOpen: true }).state,
    ).toBe("in_coaching");
  });

  it("is on track with enough good calls, and says when there are too few", () => {
    expect(coachingStateOf({ ...base, metrics: qaOnly(6, 88) }).state).toBe(
      "on_track",
    );
    expect(coachingStateOf({ ...base, metrics: qaOnly(2, 88) })).toEqual({
      state: "too_few_calls",
      reasons: [],
    });
  });
});

describe("agent profile patterns", () => {
  const stat = (key: string, s: Partial<CriterionStats>): CriterionStats => ({
    key,
    label: key,
    section: null,
    area: null,
    applicable: 0,
    met: 0,
    partial: 0,
    notMet: 0,
    points: 0,
    maxPoints: 0,
    ...s,
  });
  const stats = [
    stat("verify", { applicable: 8, met: 2, notMet: 6 }),
    stat("recap", { applicable: 5, met: 3, partial: 2 }),
    stat("hold", { applicable: 2, met: 0, notMet: 2 }), // too few calls
    stat("once", { applicable: 10, met: 9, notMet: 1 }), // missed once only
    stat("greet", { applicable: 10, met: 10 }),
    stat("name", { applicable: 3, met: 3 }),
  ];

  it("finds criteria the agent keeps missing, worst first", () => {
    expect(repeatedGaps(stats).map((s) => s.key)).toEqual(["verify", "recap"]);
  });

  it("finds criteria the agent reliably meets", () => {
    expect(strongPoints(stats).map((s) => s.key)).toEqual([
      "greet",
      "name",
      "once",
    ]);
  });

  it("sums points per performance area, in the scorecard's order", () => {
    const areas = areaScores([
      stat("a", { area: "resolution", points: 6, maxPoints: 10 }),
      stat("b", { area: "greeting", points: 4, maxPoints: 4 }),
      stat("c", { area: "resolution", points: 3, maxPoints: 5 }),
      stat("d", { area: null, points: 1, maxPoints: 1 }),
      stat("e", { area: "closing", points: 0, maxPoints: 0 }),
    ]);
    expect(areas.map((a) => [a.area, a.pct])).toEqual([
      ["greeting", 100],
      ["resolution", 60],
    ]);
    expect(areas[1]!.label).toBe("Problem resolution");
  });

  it("keeps each coaching tip once, newest first", () => {
    const tips = distinctTips(
      [
        {
          text: "Confirm the customer's  identity",
          callId: "1",
          at: "2026-12-01",
        },
        { text: "Summarise next steps", callId: "2", at: "2026-12-03" },
        {
          text: "confirm the customer's identity ",
          callId: "3",
          at: "2026-12-02",
        },
        { text: "  ", callId: "4", at: "2026-12-04" },
      ],
      5,
    );
    expect(tips.map((t) => [t.callId, t.text])).toEqual([
      ["2", "Summarise next steps"],
      ["3", "confirm the customer's identity"],
    ]);
  });
});

describe("assembleBoard", () => {
  const agent = (id: string, teamId: string | null = null): AgentInfo => ({
    id,
    name: id.toUpperCase(),
    externalId: null,
    teamId,
    team: teamId ? `Team ${teamId}` : null,
    departmentId: null,
    department: null,
    leader: null,
  });
  const qa = (calls: number, avg: number) =>
    totals({ calls, scoreSum: calls * avg, passed: calls });
  const board = (input: {
    now: [string, AgentTotals][];
    before?: [string, AgentTotals][];
    coachingOpen?: string[];
    scope?: AgentInfo[];
  }) =>
    assembleBoard({
      settings: DEFAULT_RANKING,
      scope: input.scope ?? [
        agent("a", "t1"),
        agent("b", "t1"),
        agent("c", "t2"),
        agent("d"),
        agent("e", "t2"),
      ],
      now: new Map(input.now),
      before: new Map(input.before ?? []),
      coachingOpen: new Set(input.coachingOpen ?? []),
    });

  it("ranks the agents in scope and lists the rest as idle", () => {
    const b = board({
      now: [
        ["a", qa(6, 90)],
        ["b", qa(6, 80)],
        ["c", qa(2, 99)],
        ["x", qa(9, 100)],
      ],
    });
    expect(b.rows.map((r) => [r.id, r.rank, r.eligible])).toEqual([
      ["a", 1, true],
      ["b", 2, true],
      ["c", null, false],
    ]);
    expect(b.idle.map((a) => a.id)).toEqual(["d", "e"]);
    expect(b.current.calls).toBe(14);
  });

  it("takes previous ranks and trends from the period before", () => {
    const b = board({
      now: [
        ["a", qa(6, 90)],
        ["b", qa(6, 80)],
      ],
      before: [
        ["a", qa(6, 70)],
        ["b", qa(6, 85)],
        ["e", qa(6, 60)],
      ],
    });
    const a = b.rows.find((r) => r.id === "a")!;
    const bb = b.rows.find((r) => r.id === "b")!;
    expect([a.previousRank, a.trend, a.change]).toEqual([2, "improving", 20]);
    expect([bb.previousRank, bb.trend, bb.change]).toEqual([
      1,
      "declining",
      -5,
    ]);
    expect(b.previousAgents).toBe(3);
    expect(b.previous.calls).toBe(18);
  });

  it("compares an agent with their team, and an agent without a team with everyone", () => {
    const b = board({
      now: [
        ["a", qa(5, 95)],
        ["b", qa(5, 75)],
        ["c", qa(5, 70)],
        ["e", qa(5, 70)],
        ["d", qa(10, 70)],
      ],
    });
    const reasons = (id: string) =>
      b.rows.find((r) => r.id === id)!.coaching.reasons;
    // Team t1 averages 85: b is 10 points below it.
    expect(reasons("b")).toEqual(["10 points below the team"]);
    // Team t2 averages 70, like c and e themselves.
    expect(reasons("c")).toEqual([]);
    // Everyone averages 74.6 (1865 / 25): d is not 10 below that.
    expect(reasons("d")).toEqual([]);
  });

  it("marks agents with planned or open coaching as in coaching", () => {
    const b = board({
      now: [
        ["a", qa(5, 95)],
        ["b", totals({ calls: 5, scoreSum: 450, passed: 4, critical: 1 })],
      ],
      coachingOpen: ["b"],
    });
    expect(b.rows.find((r) => r.id === "b")!.coaching).toEqual({
      state: "in_coaching",
      reasons: ["1 critical failure"],
    });
    expect(b.rows.find((r) => r.id === "a")!.coaching.state).toBe("on_track");
  });
});

describe("coaching reasons", () => {
  it("never rounds a figure up to the threshold it missed", () => {
    const metrics = metricsOf(
      totals({
        calls: 2500,
        scoreSum: 2500 * 85,
        passed: 2500,
        checked: 2500,
        breached: 251,
      }),
    );
    expect(metrics.compliance).toBeCloseTo(89.96);
    expect(
      coachingStateOf({
        metrics,
        groupQa: 85,
        change: -6.25,
        minCalls: 5,
        coachingOpen: false,
      }).reasons,
    ).toEqual(["Down 6.2 points", "Compliance at 89.9%"]);
  });
});
